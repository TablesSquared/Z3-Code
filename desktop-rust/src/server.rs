// [cheesecake] starts and watches the T3 Node server
use std::{
    fs::File,
    io::Write,
    net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket},
    os::windows::{io::AsRawHandle, process::CommandExt},
    path::PathBuf,
    process::{Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use hmac::{Hmac, Mac};
use serde_json::{Value, json};
use sha2::Sha256;
use windows::Win32::{
    Foundation::HANDLE,
    System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JobObjectExtendedLimitInformation, SetInformationJobObject,
    },
    System::Threading::CREATE_NO_WINDOW,
};

const EXIT_HOME_IN_USE: i32 = 78;
const EXIT_BAD_DATABASE: i32 = 76;
const MAX_FAILURES: u32 = 5;

#[derive(Clone)]
pub enum Event {
    Ready,
    Down,
    Failed(String),
}

pub struct Server {
    pub port: u16,
    token: String,
    entry: PathBuf,
    home: PathBuf,
    log: PathBuf,
    exposed: AtomicBool,
    restart: AtomicBool,
    child: Mutex<Option<std::process::Child>>,
    bearer: Mutex<Option<(String, Instant)>>,
    job: Job,
}

// [cheesecake] Windows ends the server when this app dies, even in a crash
struct Job(HANDLE);
// SAFETY: a job handle is a process-wide kernel handle with no thread affinity.
unsafe impl Send for Job {}
unsafe impl Sync for Job {}

impl Job {
    fn new() -> Result<Self, String> {
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        // [cheesecake] breakaway: an editor opened from T3 must outlive it
        limits.BasicLimitInformation.LimitFlags =
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
        // SAFETY: the pointer and size describe `limits`, alive for the call.
        unsafe {
            let job = CreateJobObjectW(None, None).map_err(|e| e.to_string())?;
            SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                (&raw const limits).cast(),
                size_of_val(&limits) as u32,
            )
            .map_err(|e| e.to_string())?;
            Ok(Self(job))
        }
    }
}

impl Server {
    pub fn new(entry: PathBuf, home: PathBuf, log: PathBuf, exposed: bool) -> Result<Self, String> {
        let port = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
            .and_then(|l| l.local_addr())
            .map_err(|e| e.to_string())?
            .port();
        Ok(Self {
            port,
            token: secret()?,
            entry,
            home,
            log,
            exposed: exposed.into(),
            restart: false.into(),
            child: Mutex::default(),
            bearer: Mutex::default(),
            job: Job::new()?,
        })
    }

    pub fn base(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    pub fn bootstraps(&self, ready: bool) -> Value {
        let mut entry = json!({
            "id": "primary",
            "label": "This computer",
            "runningDistro": null,
            "httpBaseUrl": self.base(),
            "wsBaseUrl": format!("ws://127.0.0.1:{}", self.port),
        });
        if ready {
            entry["bootstrapToken"] = json!(self.token);
        }
        json!([entry])
    }

    pub fn exposure(&self) -> Value {
        let exposed = self.exposed.load(Ordering::Relaxed);
        let host = exposed.then(lan_address).flatten();
        json!({
            "mode": if exposed { "network-accessible" } else { "local-only" },
            "endpointUrl": host.map(|h| format!("http://{h}:{}", self.port)),
            "advertisedHost": host.map(|h| h.to_string()),
            "tailscaleServeEnabled": false,
            "tailscaleServePort": 443,
        })
    }

    pub fn endpoints(&self) -> Value {
        let endpoint = |id: String, label: &str, base: String, reach: &str, about: &str| {
            json!({
                "id": id,
                "label": label,
                "provider": { "id": "desktop-core", "label": "Desktop", "kind": "core", "isAddon": false },
                "httpBaseUrl": format!("{base}/"),
                "wsBaseUrl": format!("{}/", base.replacen("http", "ws", 1)),
                "reachability": reach,
                "compatibility": { "hostedHttpsApp": "mixed-content-blocked", "desktopApp": "compatible" },
                "source": "desktop-core",
                "status": "available",
                "description": about,
            })
        };
        let mut list = vec![endpoint(
            format!("desktop-loopback:{}", self.port),
            "This machine",
            self.base(),
            "loopback",
            "Loopback endpoint for this desktop app.",
        )];
        if let Some(base) = self.exposure()["endpointUrl"].as_str() {
            let mut lan = endpoint(
                format!("desktop-lan:{base}"),
                "Local network",
                base.into(),
                "lan",
                "Reachable from devices on the same network.",
            );
            lan["isDefault"] = json!(true);
            list.push(lan);
        }
        json!(list)
    }

    pub fn set_exposed(&self, exposed: bool) {
        if self.exposed.swap(exposed, Ordering::Relaxed) != exposed {
            self.restart.store(true, Ordering::Relaxed);
            self.kill();
        }
    }

    pub fn kill(&self) {
        if let Some(child) = self.child.lock().unwrap().as_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    /// Runs until the server cannot be kept up.
    pub fn watch(self: Arc<Self>, notify: impl Fn(Event)) {
        let mut failures = 0;
        loop {
            let started = Instant::now();
            let code = match self.run_once(&notify) {
                Ok(code) => code,
                Err(error) => return notify(Event::Failed(error)),
            };
            if self.restart.swap(false, Ordering::Relaxed) {
                notify(Event::Down);
                continue;
            }
            let log = self.log.display();
            match code {
                Some(EXIT_HOME_IN_USE) => {
                    return notify(Event::Failed(format!(
                        "Another T3 is already using this data folder:\n{}\n\nClose it, then open Zenith again.",
                        self.home.display()
                    )));
                }
                Some(EXIT_BAD_DATABASE) => {
                    return notify(Event::Failed(format!(
                        "This data folder was made by a different T3 version.\n\nDetails: {log}"
                    )));
                }
                _ => {}
            }
            failures = if started.elapsed() > Duration::from_secs(60) {
                1
            } else {
                failures + 1
            };
            if failures >= MAX_FAILURES {
                return notify(Event::Failed(format!(
                    "The T3 server keeps stopping.\n\nDetails: {log}"
                )));
            }
            notify(Event::Down);
            thread::sleep(Duration::from_secs(1 << (failures - 1)));
        }
    }

    fn run_once(&self, notify: &impl Fn(Event)) -> Result<Option<i32>, String> {
        let log = File::create(&self.log).map_err(|e| e.to_string())?;
        let proof_key = secret()?;
        let mut command = node();
        let mut child = command
            .arg(&self.entry)
            .args(["--bootstrap-fd", "0"])
            .env("T3CODE_DEV_ALLOWED_ORIGINS", crate::assets::ORIGIN)
            .current_dir(&self.home)
            .stdin(Stdio::piped())
            .stdout(log.try_clone().map_err(|e| e.to_string())?)
            .stderr(log)
            .spawn()
            .map_err(|e| format!("Could not start Node.js: {e}"))?;
        // SAFETY: both handles are open for the call.
        unsafe { AssignProcessToJobObject(self.job.0, HANDLE(child.as_raw_handle())) }
            .map_err(|e| e.to_string())?;
        let exposed = self.exposed.load(Ordering::Relaxed);
        let envelope = json!({
            "mode": "desktop",
            "noBrowser": true,
            "port": self.port,
            "t3Home": self.home,
            "host": if exposed { "0.0.0.0" } else { "127.0.0.1" },
            "desktopBootstrapToken": self.token,
            "desktopReadinessSecret": proof_key,
            "tailscaleServeEnabled": false,
            "tailscaleServePort": 443,
        });
        // [cheesecake] a failed write means it already exited; wait() reports why
        let _ = writeln!(child.stdin.take().expect("stdin is piped"), "{envelope}");
        *self.child.lock().unwrap() = Some(child);
        *self.bearer.lock().unwrap() = None;

        let mut ready = false;
        loop {
            let status = self.child.lock().unwrap().as_mut().map(|c| c.try_wait());
            match status {
                Some(Ok(None)) => {}
                Some(Ok(Some(status))) => return Ok(status.code()),
                Some(Err(error)) => return Err(error.to_string()),
                None => return Ok(None),
            }
            if !ready && self.answers(&proof_key) {
                ready = true;
                notify(Event::Ready);
            }
            thread::sleep(Duration::from_millis(if ready { 500 } else { 15 }));
        }
    }

    // [cheesecake] proves the port is held by our server, not a stranger
    fn answers(&self, key: &str) -> bool {
        // [cheesecake] Windows retries a refused connection for 2 s, so give up early and ask again
        let address = SocketAddr::from((Ipv4Addr::LOCALHOST, self.port));
        if TcpStream::connect_timeout(&address, Duration::from_millis(40)).is_err() {
            return false;
        }
        let Ok(challenge) = secret() else {
            return false;
        };
        let url = format!(
            "{}/.well-known/t3/desktop-readiness?challenge={challenge}",
            self.base()
        );
        let Ok(mut reply) = agent(2).get(&url).call() else {
            return false;
        };
        let Ok(text) = reply.body_mut().read_to_string() else {
            return false;
        };
        text.contains(&hmac(key, &format!("t3-desktop-readiness:{challenge}")))
    }

    /// `rejected` is a token the server refused: never given out again.
    pub fn bearer(&self, rejected: Option<&str>) -> Result<String, String> {
        let mut cached = self.bearer.lock().unwrap();
        if let Some((token, until)) = &*cached
            && Instant::now() < *until
            && rejected != Some(token)
        {
            return Ok(token.clone());
        }
        let form = [
            (
                "grant_type",
                "urn:ietf:params:oauth:grant-type:token-exchange",
            ),
            ("subject_token", self.token.as_str()),
            (
                "subject_token_type",
                "urn:t3:params:oauth:token-type:environment-bootstrap",
            ),
            (
                "requested_token_type",
                "urn:ietf:params:oauth:token-type:access_token",
            ),
            ("client_label", "Z3 Code"),
            ("client_device_type", "desktop"),
            ("client_os", "Windows"),
        ];
        let body: Value = agent(15)
            .post(format!("{}/oauth/token", self.base()))
            .send_form(form)
            .map_err(|e| format!("The local server refused sign-in: {e}"))?
            .body_mut()
            .read_json()
            .map_err(|e| e.to_string())?;
        let token = body["access_token"]
            .as_str()
            .ok_or("Unexpected sign-in reply.")?;
        let life = body["expires_in"].as_u64().unwrap_or(600);
        *cached = Some((token.into(), Instant::now() + Duration::from_secs(life / 2)));
        Ok(token.into())
    }
}

/// Node.js without a console window or settings left over from another T3.
pub fn node() -> Command {
    let mut command = Command::new("node");
    for (name, _) in std::env::vars_os() {
        let upper = name.to_string_lossy().to_ascii_uppercase();
        if upper.starts_with("T3CODE_") || upper.starts_with("VITE_") {
            command.env_remove(name);
        }
    }
    command.creation_flags(CREATE_NO_WINDOW.0);
    command
}

pub fn agent(seconds: u64) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(seconds)))
        .build()
        .into()
}

pub fn secret() -> Result<String, String> {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    Ok(hex(&bytes))
}

fn hmac(key: &str, message: &str) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes()).expect("any key length works");
    mac.update(message.as_bytes());
    hex(&mac.finalize().into_bytes())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

// [cheesecake] asks Windows which address it would use; sends nothing
fn lan_address() -> Option<Ipv4Addr> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("192.0.2.1:9").ok()?;
    match socket.local_addr().ok()?.ip() {
        std::net::IpAddr::V4(ip) if !ip.is_loopback() => Some(ip),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn hmac_matches_the_published_example() {
        assert_eq!(
            super::hmac("Jefe", "what do ya want for nothing?"),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }
}
