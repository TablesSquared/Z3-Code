//! Pairing link -> bearer token (kept in Windows Credential Manager) -> WebSocket ticket.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use url::Url;

const SERVICE: &str = "t3-zenith-native";
const ACCOUNT: &str = "session";

// [cheesecake] no Debug: the token must never reach a log
#[derive(Clone, Serialize, Deserialize)]
pub struct Session {
    pub base: String,
    pub token: String,
}

/// Accepts `/pair#token=`, `?token=`, `t3code://pair?pairingUrl=` and the hosted `?host=` form.
pub fn parse_pairing_url(input: &str) -> Result<(Url, String), &'static str> {
    const BAD: &str = "That is not a pairing link.";
    let mut url = Url::parse(input.trim()).map_err(|_| BAD)?;
    if url.scheme().starts_with("t3code") {
        let inner = query(&url, "pairingUrl").ok_or(BAD)?;
        url = Url::parse(&inner).map_err(|_| BAD)?;
    }
    let token = url::form_urlencoded::parse(url.fragment().unwrap_or_default().as_bytes())
        .find(|(key, _)| key == "token")
        .map(|(_, value)| value.into_owned())
        .or_else(|| query(&url, "token"))
        .filter(|token| !token.is_empty())
        .ok_or("The link has no pairing token.")?;
    let mut base = match query(&url, "host") {
        Some(host) => Url::parse(&host).map_err(|_| BAD)?,
        None => url,
    };
    let scheme = match base.scheme() {
        "http" | "ws" => "http",
        "https" | "wss" => "https",
        _ => return Err(BAD),
    };
    base.set_scheme(scheme).map_err(|_| BAD)?;
    base.set_path("/");
    base.set_query(None);
    base.set_fragment(None);
    Ok((base, token))
}

fn query(url: &Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Could not start the HTTP client.".into())
}

pub async fn pair(link: &str) -> Result<Session, String> {
    let (base, pairing) = parse_pairing_url(link)?;
    let endpoint = base
        .join("oauth/token")
        .map_err(|_| "Bad server address.")?;
    let form = [
        (
            "grant_type",
            "urn:ietf:params:oauth:grant-type:token-exchange",
        ),
        ("subject_token", pairing.as_str()),
        (
            "subject_token_type",
            "urn:t3:params:oauth:token-type:environment-bootstrap",
        ),
        (
            "requested_token_type",
            "urn:ietf:params:oauth:token-type:access_token",
        ),
        ("client_label", "T3 Zenith Native"),
        ("client_device_type", "desktop"),
        ("client_os", "Windows"),
    ];
    let response = client()?
        .post(endpoint)
        .form(&form)
        .send()
        .await
        .map_err(|_| "Could not reach the server.")?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!(
            "The server refused the link ({status}). Links work once; make a new one."
        ));
    }
    let body: Value = response
        .json()
        .await
        .map_err(|_| "Unexpected server reply.")?;
    let token = body["access_token"]
        .as_str()
        .ok_or("Unexpected server reply.")?;
    Ok(Session {
        base: base.into(),
        token: token.into(),
    })
}

pub enum TicketError {
    /// The session was revoked or expired.
    Unauthorized,
    Unreachable,
}

/// The `/ws` URL with a fresh short-lived ticket.
pub async fn socket_url(session: &Session) -> Result<String, TicketError> {
    use TicketError::{Unauthorized, Unreachable};
    let mut url = Url::parse(&session.base).map_err(|_| Unauthorized)?;
    let endpoint = url
        .join("api/auth/websocket-ticket")
        .map_err(|_| Unauthorized)?;
    let response = client()
        .map_err(|_| Unreachable)?
        .post(endpoint)
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| Unreachable)?;
    if matches!(response.status().as_u16(), 401 | 403) {
        return Err(Unauthorized);
    }
    let body: Value = response
        .error_for_status()
        .map_err(|_| Unreachable)?
        .json()
        .await
        .map_err(|_| Unreachable)?;
    let ticket = body["ticket"].as_str().ok_or(Unreachable)?;
    let scheme = if url.scheme() == "https" { "wss" } else { "ws" };
    url.set_scheme(scheme).map_err(|_| Unreachable)?;
    url.set_path("/ws");
    url.query_pairs_mut()
        .append_pair("orchestrationProtocol", "2")
        .append_pair("wsTicket", ticket);
    Ok(url.into())
}

fn entry() -> Result<keyring::Entry, keyring::Error> {
    keyring::Entry::new(SERVICE, ACCOUNT)
}

pub fn load() -> Option<Session> {
    let secret = entry().ok()?.get_password().ok()?;
    serde_json::from_str(&secret).ok()
}

pub fn save(session: &Session) -> Result<(), String> {
    let secret = serde_json::to_string(session).map_err(|_| "Could not encode the session.")?;
    entry()
        .and_then(|e| e.set_password(&secret))
        .map_err(|_| "Windows Credential Manager refused to save the session.".into())
}

pub fn forget() -> Result<(), String> {
    match entry().and_then(|e| e.delete_credential()) {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Could not remove the saved session from Credential Manager.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::parse_pairing_url;

    #[test]
    fn reads_the_link_forms() {
        for link in [
            "http://127.0.0.1:4000/pair#token=ABC",
            "  http://127.0.0.1:4000/pair?token=ABC  ",
            "t3code://pair?pairingUrl=http%3A%2F%2F127.0.0.1%3A4000%2Fpair%23token%3DABC",
            "https://app.example/pair?host=http%3A%2F%2F127.0.0.1%3A4000#token=ABC",
        ] {
            let (base, token) = parse_pairing_url(link).expect(link);
            assert_eq!(
                (base.as_str(), token.as_str()),
                ("http://127.0.0.1:4000/", "ABC")
            );
        }
        assert!(parse_pairing_url("http://127.0.0.1:4000/pair").is_err());
        assert!(parse_pairing_url("hello").is_err());
    }
}
