// [cheesecake] bridge calls that may block; each runs on its own thread
use std::{fs, path::PathBuf};

use serde_json::{Value, json};
use url::Url;
use windows::{
    Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    core::{HSTRING, w},
};

use crate::{
    capture::Capture,
    helper::Helper,
    server::{Server, agent},
    store::{Store, decode64, encode64},
    touchpad,
};

const MEDIA_LIMIT: u64 = 256 * 1024 * 1024;
const THEME_LIMIT: u64 = 256 * 1024;

pub fn run(
    method: &str,
    args: &[Value],
    server: &Server,
    store: &Store,
    helper: &Helper,
    capture: &Capture,
) -> Result<Value, String> {
    let text = |i: usize| args.get(i).and_then(Value::as_str);
    let need = |i: usize| text(i).ok_or_else(|| format!("{method}: bad argument {i}"));
    match method {
        "bearerToken" => server.bearer(text(0)).map(Value::from),
        "getClientSettings" => store.client_settings(),
        "setClientSettings" => {
            let settings = args
                .first()
                .filter(|v| v.is_object())
                .ok_or("Bad settings.")?;
            store.set_client_settings(settings)?;
            capture.apply(settings);
            Ok(Value::Null)
        }
        "getConnectionCatalog" => store.catalog(),
        "setConnectionCatalog" => {
            let saved = store.set_catalog(need(0)?);
            if let Some(claim) = text(1) {
                helper.call(
                    "finishSshTunnelClaim",
                    &[json!(claim), json!(saved.is_ok())],
                )?;
            }
            saved.map(|()| json!(true))
        }
        "openExternal" => Ok(json!(open_external(need(0)?))),
        "readMedia" => Ok(read_media(need(0)?)),
        "writeClipboardPng" => write_png(need(0)?).map(|()| Value::Null),
        "probeEditors" => Ok(json!(editors())),
        "getExposure" => Ok(server.exposure()),
        "setExposure" => {
            if server.joined() {
                return Err("T3 Code runs the server now. Change this there.".into());
            }
            let exposed = need(0)? == "network-accessible";
            store.set_exposed(exposed)?;
            server.set_exposed(exposed);
            Ok(server.exposure())
        }
        "hostEnvironmentId" => Ok(json!(store.environment_id())),
        "captureState" => Ok(capture.state()),
        "captureCheck" => capture.check(args.first().unwrap_or(&Value::Null)),
        "captureSuppress" => {
            capture.suppress(args.first() == Some(&json!(true)));
            Ok(Value::Null)
        }
        "captureList" => Ok(capture.list()),
        "captureRead" => capture.read(need(0)?),
        "captureDone" => {
            capture.remove(need(0)?);
            Ok(Value::Null)
        }
        "trackpadInfo" => Ok(touchpad::info()),
        "trackpadSettings" => {
            touchpad::open_settings();
            Ok(Value::Null)
        }
        "getEndpoints" => Ok(server.endpoints()),
        "importInfo" | "importT3" => helper.call(method, &[json!(store.home)]),
        _ => helper.call(method, args),
    }
}

pub fn theme_files(paths: Vec<PathBuf>) -> Value {
    paths
        .into_iter()
        .map(|path| {
            let name = path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned();
            let size = fs::metadata(&path).map_or(0, |m| m.len());
            let text = if size > THEME_LIMIT {
                String::new()
            } else {
                fs::read_to_string(&path).unwrap_or_default()
            };
            json!({ "name": name, "size": size, "text": text })
        })
        .collect()
}

// [cheesecake] a page must not start any program: web links and editor links only
fn is_safe(url: &Url) -> bool {
    match url.scheme() {
        "http" | "https" => true,
        "vscode" | "vscode-insiders" | "vscodium" | "cursor" => {
            url.username().is_empty()
                && url.password().is_none()
                && matches!(url.host_str(), Some("vscode-remote" | "file"))
        }
        "zed" => url.host_str() == Some("ssh"),
        "jetbrains" => url.host_str() == Some("gateway") && url.path() == "/ssh/environment",
        _ => false,
    }
}

pub fn open_external(raw: &str) -> bool {
    let Some(url) = Url::parse(raw).ok().filter(is_safe) else {
        return false;
    };
    // SAFETY: both strings are null-terminated and outlive the call.
    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(url.as_str()),
            None,
            None,
            SW_SHOWNORMAL,
        )
    };
    result.0 as usize > 32
}

/// Shows a web page in the user's browser; other links from a new window are ignored.
pub fn open_web(raw: &str) {
    if Url::parse(raw).is_ok_and(|url| matches!(url.scheme(), "http" | "https")) {
        open_external(raw);
    }
}

fn read_media(raw: &str) -> Value {
    if !Url::parse(raw).is_ok_and(|url| matches!(url.scheme(), "http" | "https")) {
        return Value::Null;
    }
    let mut reply = match agent(120).get(raw).call() {
        Ok(reply) => reply,
        Err(ureq::Error::StatusCode(status)) => {
            return json!({ "status": status, "mimeType": "", "data": "" });
        }
        Err(_) => return Value::Null,
    };
    let status = reply.status().as_u16();
    let mime = reply
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default()
        .to_owned();
    match reply
        .body_mut()
        .with_config()
        .limit(MEDIA_LIMIT)
        .read_to_vec()
    {
        Ok(data) => json!({ "status": status, "mimeType": mime, "data": encode64(&data) }),
        Err(ureq::Error::BodyExceedsLimit(_)) => {
            json!({ "status": 413, "mimeType": mime, "data": "" })
        }
        Err(_) => Value::Null,
    }
}

/// Decodes a PNG to 8-bit RGBA.
pub fn decode_png(bytes: &[u8]) -> Result<(Vec<u8>, u32, u32), String> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::ALPHA | png::Transformations::STRIP_16);
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let mut pixels = vec![0; reader.output_buffer_size().ok_or("Image too large.")?];
    let info = reader.next_frame(&mut pixels).map_err(|e| e.to_string())?;
    pixels.truncate(info.buffer_size());
    if info.color_type == png::ColorType::GrayscaleAlpha {
        pixels = pixels
            .as_chunks::<2>()
            .0
            .iter()
            .flat_map(|p| [p[0], p[0], p[0], p[1]])
            .collect();
    }
    Ok((pixels, info.width, info.height))
}

pub fn decode_data_url(url: &str) -> Option<(Vec<u8>, u32, u32)> {
    let data = url.strip_prefix("data:image/png;base64,")?;
    decode_png(&decode64(data).ok()?).ok()
}

fn write_png(data: &str) -> Result<(), String> {
    let (pixels, width, height) = decode_png(&decode64(data)?)?;
    arboard::Clipboard::new()
        .and_then(|mut clipboard| {
            clipboard.set_image(arboard::ImageData {
                width: width as usize,
                height: height as usize,
                bytes: pixels.into(),
            })
        })
        .map_err(|e| e.to_string())
}

fn editors() -> Vec<&'static str> {
    const EDITORS: &[(&str, &[&str])] = &[
        ("cursor", &["cursor"]),
        ("vscode", &["code"]),
        ("vscode-insiders", &["code-insiders"]),
        ("vscodium", &["codium"]),
        ("zed", &["zed", "zeditor"]),
    ];
    let folders: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).collect())
        .unwrap_or_default();
    let found = |command: &&str| {
        folders.iter().any(|folder| {
            ["exe", "cmd", "bat"]
                .iter()
                .any(|ext| folder.join(format!("{command}.{ext}")).is_file())
        })
    };
    EDITORS
        .iter()
        .filter(|(_, commands)| commands.iter().any(found))
        .map(|(id, _)| *id)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_and_editor_links_open() {
        let safe = |raw: &str| Url::parse(raw).is_ok_and(|url| is_safe(&url));
        assert!(safe("https://example.com"));
        assert!(safe("vscode://vscode-remote/ssh-remote+box/home"));
        assert!(!safe("file:///C:/Windows/System32/calc.exe"));
        assert!(!safe("vscode://some.extension/run"));
        assert!(!safe("ms-settings:privacy"));
        assert!(!safe("javascript:alert(1)"));
    }
}
