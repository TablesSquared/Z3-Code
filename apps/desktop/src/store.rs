// [cheesecake] settings files; same names and places as the Electron app
use std::{
    fs, io,
    path::{Path, PathBuf},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use base64::{Engine, prelude::BASE64_STANDARD};
use serde_json::{Value, json};
use windows::Win32::{
    Foundation::{HLOCAL, LocalFree},
    Security::Cryptography::{CRYPT_INTEGER_BLOB, CryptProtectData, CryptUnprotectData},
};

pub struct Store {
    pub home: PathBuf,
    pub shell: PathBuf,
    /// The server's folder: `home`, or the T3 Code app's while the two share their threads.
    pub data: PathBuf,
}

impl Store {
    pub fn open(home: PathBuf) -> io::Result<Self> {
        let shell = home.join("rust-shell");
        fs::create_dir_all(&shell)?;
        fs::create_dir_all(home.join("userdata"))?;
        Ok(Self {
            data: home.clone(),
            home,
            shell,
        })
    }

    pub fn client_settings(&self) -> Result<Value, String> {
        read_json(&self.home.join("userdata/client-settings.json"))
    }

    pub fn set_client_settings(&self, settings: &Value) -> Result<(), String> {
        write(
            &self.home.join("userdata/client-settings.json"),
            pretty(settings).as_bytes(),
        )
    }

    // [cheesecake] holds sign-in tokens, so it is encrypted for this Windows user
    pub fn catalog(&self) -> Result<Value, String> {
        let raw = match fs::read(self.shell.join("connections.bin")) {
            Ok(raw) => raw,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Value::Null),
            Err(error) => return Err(error.to_string()),
        };
        let text = String::from_utf8(protect(&raw, false)?).map_err(|e| e.to_string())?;
        Ok(json!(text))
    }

    pub fn set_catalog(&self, catalog: &str) -> Result<(), String> {
        write(
            &self.shell.join("connections.bin"),
            &protect(catalog.as_bytes(), true)?,
        )
    }

    pub fn window(&self) -> Value {
        read_json(&self.shell.join("window.json")).unwrap_or_default()
    }

    pub fn set_window(&self, value: &Value) {
        let _ = write(&self.shell.join("window.json"), pretty(value).as_bytes());
    }

    pub fn exposed(&self) -> bool {
        self.network()["exposed"] == true
    }

    pub fn local(&self) -> bool {
        self.network()["local"] != false
    }

    pub fn shared(&self) -> bool {
        self.network()["shared"] == true
    }

    pub fn environment_id(&self) -> Option<String> {
        crate::share::environment_id(&self.data)
    }

    /// The sign-in for T3 Code's server and how long it is still good.
    pub fn shared_session(&self) -> Option<(String, Duration)> {
        let raw = fs::read(self.shell.join("shared-session.bin")).ok()?;
        let saved: Value = serde_json::from_slice(&protect(&raw, false).ok()?).ok()?;
        let left = Duration::from_secs(saved["until"].as_u64()?).checked_sub(now())?;
        Some((saved["token"].as_str()?.to_owned(), left))
    }

    pub fn set_shared_session(&self, token: &str, life: Duration) -> Result<(), String> {
        let saved = json!({ "token": token, "until": (now() + life).as_secs() }).to_string();
        write(
            &self.shell.join("shared-session.bin"),
            &protect(saved.as_bytes(), true)?,
        )
    }

    fn network(&self) -> Value {
        read_json(&self.shell.join("network.json")).unwrap_or_default()
    }

    pub fn set_exposed(&self, exposed: bool) -> Result<(), String> {
        self.set_network("exposed", exposed)
    }

    pub fn set_local(&self, local: bool) -> Result<(), String> {
        self.set_network("local", local)
    }

    pub fn set_shared(&self, shared: bool) -> Result<(), String> {
        self.set_network("shared", shared)
    }

    fn set_network(&self, name: &str, on: bool) -> Result<(), String> {
        let mut network = self.network();
        network[name] = json!(on);
        write(
            &self.shell.join("network.json"),
            pretty(&network).as_bytes(),
        )
    }
}

/// Swaps in the copy that the import left in `import-ready`. The old data is kept beside it.
/// A stop halfway is made good by the next call.
pub fn take_import(home: &Path) -> Result<(), String> {
    let (ready, data) = (home.join("import-ready"), home.join("userdata"));
    if !ready.is_dir() {
        return Ok(());
    }
    let mut old = None;
    if data.exists() {
        let stamp = now().as_secs();
        let kept = home.join(format!("userdata-before-import-{stamp}"));
        if let Err(error) = move_folder(&data, &kept) {
            // [cheesecake] else a later start would replace newer work without a word
            let _ = fs::remove_dir_all(&ready);
            return Err(error);
        }
        old = Some(kept);
    }
    move_folder(&ready, &data).inspect_err(|_| {
        if let Some(old) = &old {
            let _ = fs::rename(old, &data);
            let _ = fs::remove_dir_all(&ready);
        }
    })
}

// [cheesecake] the server that just ended, or a virus scanner, may hold a file for a moment
fn move_folder(from: &Path, to: &Path) -> Result<(), String> {
    let mut tries = 0;
    loop {
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(_) if tries < 50 => {
                tries += 1;
                thread::sleep(Duration::from_millis(100));
            }
            Err(error) => return Err(format!("{}: {error}", from.display())),
        }
    }
}

fn now() -> Duration {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
}

fn pretty(value: &Value) -> String {
    serde_json::to_string_pretty(value).expect("JSON values always serialise")
}

fn read_json(path: &Path) -> Result<Value, String> {
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display())),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Value::Null),
        Err(error) => Err(error.to_string()),
    }
}

// [cheesecake] write beside, then swap, so a crash never leaves half a file
pub fn write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let temp = path.with_extension("tmp");
    fs::write(&temp, bytes)
        .and_then(|()| fs::rename(&temp, path))
        .map_err(|e| e.to_string())
}

fn protect(data: &[u8], lock: bool) -> Result<Vec<u8>, String> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(data.len()).map_err(|e| e.to_string())?,
        pbData: data.as_ptr().cast_mut(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // SAFETY: `input` borrows `data` for the call; Windows allocates `output`, freed below.
    unsafe {
        if lock {
            CryptProtectData(&input, None, None, None, None, 0, &mut output)
        } else {
            CryptUnprotectData(&input, None, None, None, None, 0, &mut output)
        }
        .map_err(|e| e.to_string())?;
        let bytes = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(output.pbData.cast())));
        Ok(bytes)
    }
}

pub fn decode64(text: &str) -> Result<Vec<u8>, String> {
    BASE64_STANDARD.decode(text).map_err(|e| e.to_string())
}

pub fn encode64(bytes: &[u8]) -> String {
    BASE64_STANDARD.encode(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_import_replaces_the_data_and_keeps_the_old() {
        let home = std::env::temp_dir().join(format!("zenith-import-{}", std::process::id()));
        let (ready, data) = (home.join("import-ready"), home.join("userdata"));
        let fill = |folder: &Path, text: &str| {
            fs::create_dir_all(folder).unwrap();
            fs::write(folder.join("who"), text).unwrap();
        };
        let who = || fs::read_to_string(data.join("who")).unwrap();
        fill(&data, "old");
        take_import(&home).unwrap();
        assert_eq!(who(), "old");
        fill(&ready, "new");
        take_import(&home).unwrap();
        assert_eq!(who(), "new");
        assert!(!ready.exists());
        let kept = fs::read_dir(&home)
            .unwrap()
            .flatten()
            .find(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("userdata-before-import-")
            })
            .unwrap();
        assert_eq!(fs::read_to_string(kept.path().join("who")).unwrap(), "old");
        // stopped between the two moves
        fs::remove_dir_all(&data).unwrap();
        fill(&ready, "again");
        take_import(&home).unwrap();
        assert_eq!(who(), "again");
        fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn catalog_is_encrypted_and_round_trips() {
        let home = std::env::temp_dir().join(format!("zenith-store-{}", std::process::id()));
        let store = Store::open(home.clone()).unwrap();
        assert_eq!(store.catalog().unwrap(), Value::Null);
        store.set_catalog("secret-token").unwrap();
        let raw = fs::read(store.shell.join("connections.bin")).unwrap();
        assert!(!raw.windows(6).any(|part| part == b"secret"));
        assert_eq!(store.catalog().unwrap(), json!("secret-token"));
        store
            .set_shared_session("secret-token", Duration::from_secs(60))
            .unwrap();
        let (token, left) = store.shared_session().unwrap();
        assert_eq!(token, "secret-token");
        assert!(left <= Duration::from_secs(60) && left > Duration::from_secs(50));
        store
            .set_shared_session("secret-token", Duration::ZERO)
            .unwrap();
        assert!(
            store
                .shared_session()
                .is_none_or(|(_, left)| left.is_zero())
        );
        fs::remove_dir_all(home).unwrap();
    }
}
