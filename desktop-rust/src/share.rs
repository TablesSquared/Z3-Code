// [cheesecake] one data folder with the T3 Code app: joins its server, or runs T3's own one while it is closed
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
};

use serde_json::Value;
use windows::{
    Win32::{
        Foundation::{CloseHandle, HANDLE, WAIT_TIMEOUT},
        System::Threading::{
            CREATE_NO_WINDOW, INFINITE, OpenProcess, PROCESS_SYNCHRONIZE, WaitForSingleObject,
        },
        UI::WindowsAndMessaging::{FindWindowExW, HWND_MESSAGE},
    },
    core::{HSTRING, w},
};

use crate::server::{agent, clean};

pub struct T3 {
    exe: PathBuf,
    pub home: PathBuf,
    profile: HSTRING,
}

/// A server of the shared folder that this app did not start.
pub struct Running {
    pub port: u16,
    process: HANDLE,
}

impl Drop for Running {
    fn drop(&mut self) {
        // SAFETY: opened in `T3::running`, closed once.
        let _ = unsafe { CloseHandle(self.process) };
    }
}

impl Running {
    pub fn wait(&self) {
        // SAFETY: the handle is open as long as `self`.
        unsafe { WaitForSingleObject(self.process, INFINITE) };
    }
}

impl T3 {
    /// `None` when the T3 Code app is not installed.
    pub fn find(home: Option<PathBuf>, profile: Option<PathBuf>) -> Option<Self> {
        let variable = |name: &str| std::env::var_os(name).map(PathBuf::from);
        let programs = variable("LOCALAPPDATA")?.join("Programs/t3code");
        let exe = ["T3 Code (Beta).exe", "T3 Code.exe", "T3 Code (Alpha).exe"]
            .iter()
            .map(|name| programs.join(name))
            .find(|exe| exe.is_file())?;
        let home = home.or_else(|| Some(std::env::home_dir()?.join(".t3")))?;
        let profile = profile.or_else(|| Some(variable("APPDATA")?.join("t3code-v2")))?;
        programs
            .join("resources/server.asar")
            .is_file()
            .then(|| Self {
                exe,
                home,
                profile: HSTRING::from(profile.as_os_str()),
            })
    }

    /// Chromium's single-instance window carries the profile folder as its name.
    pub fn is_open(&self) -> bool {
        // SAFETY: a plain lookup; both strings outlive it.
        unsafe {
            FindWindowExW(
                Some(HWND_MESSAGE),
                None,
                w!("Chrome_MessageWindow"),
                &self.profile,
            )
        }
        .is_ok()
    }

    /// T3's own server program, so the database always fits the installed version.
    pub fn server(&self) -> Command {
        let resources = self.exe.with_file_name("resources");
        let mut command = Command::new(&self.exe);
        clean(&mut command);
        command
            .env("ELECTRON_RUN_AS_NODE", "1")
            .arg("--require")
            .arg(resources.join("app.asar/apps/desktop/dist-electron/compileCache.cjs"))
            .arg(resources.join("server.asar/apps/server/dist/bin.mjs"))
            .creation_flags(CREATE_NO_WINDOW.0);
        command
    }

    pub fn running(&self) -> Option<Running> {
        let data = self.home.join("userdata");
        let state: Value =
            serde_json::from_str(&fs::read_to_string(data.join("server-runtime.json")).ok()?)
                .ok()?;
        let pid = u32::try_from(state["pid"].as_u64()?).ok()?;
        let port = u16::try_from(state["port"].as_u64()?).ok()?;
        // SAFETY: the handle goes straight into `Running`, which closes it.
        let running = Running {
            port,
            process: unsafe { OpenProcess(PROCESS_SYNCHRONIZE, false, pid) }.ok()?,
        };
        // SAFETY: the handle was just opened.
        let alive = unsafe { WaitForSingleObject(running.process, 0) } == WAIT_TIMEOUT;
        // [cheesecake] the file outlives a killed server, and Windows gives its numbers to others
        (alive && environment(port)? == environment_id(&self.home)?).then_some(running)
    }

    /// A one-time sign-in code from T3's own command, for the server that has the folder.
    pub fn pair(&self) -> Result<String, String> {
        let output = self
            .server()
            .arg("pair")
            .arg("--base-dir")
            .arg(&self.home)
            .args(["--label", "Z3 Code", "--ttl", "5m"])
            .output()
            .map_err(|e| e.to_string())?;
        token(&String::from_utf8_lossy(&output.stdout))
            .ok_or_else(|| "T3 Code gave no sign-in code.".into())
    }
}

fn token(text: &str) -> Option<String> {
    text.lines()
        .find_map(|line| line.trim().strip_prefix("Token:"))
        .map(|token| token.trim().to_owned())
        .filter(|token| !token.is_empty())
}

fn environment(port: u16) -> Option<String> {
    let url = format!("http://127.0.0.1:{port}/.well-known/t3/environment");
    let about: Value = agent(2).get(url).call().ok()?.body_mut().read_json().ok()?;
    Some(about["environmentId"].as_str()?.to_owned())
}

/// The id the server recorded for this computer.
pub fn environment_id(home: &Path) -> Option<String> {
    let id = fs::read_to_string(home.join("userdata/environment-id")).ok()?;
    Some(id.trim().to_owned()).filter(|id| !id.is_empty())
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_code_is_read_from_the_reply() {
        let text = "Pair with this server\n  Token: AB12-CD34 \nPairing URL: http://x";
        assert_eq!(super::token(text), Some("AB12-CD34".into()));
        assert_eq!(super::token("No running T3 Code server found."), None);
    }
}
