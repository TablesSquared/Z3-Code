//! What only Linux does: the one-mixer rule and the guard process.
use crate::quiet;
use std::{
    env,
    fs::{File, OpenOptions},
    io::Read,
    os::unix::{
        net::{UnixListener, UnixStream},
        process::CommandExt,
    },
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::Duration,
};

/// Share of the time between two runs that one run may take.
pub const KEEPS_UP: f32 = 0.8;
/// Delay kept for a run that takes longer than the ones at the start; other programs share the processor.
pub const HEADROOM: f32 = 2.0;
/// The delay grows no further than this.
pub const MOST_DELAY: usize = 11 * crate::audio::RATE as usize / 2;
pub const TOO_SLOW: &str = "This computer is too slow for live stems.";

pub fn start() {}

/// Gets a connection when a newer mixer asks this one to stop.
pub struct Asked(UnixListener);

impl Asked {
    pub fn wait(self) {
        let _ = self.0.accept();
    }
}

fn dir(home: &Path) -> PathBuf {
    env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from).unwrap_or_else(|| home.into())
}

fn lock(home: &Path) -> Option<File> {
    OpenOptions::new().create(true).truncate(false).write(true).open(dir(home).join("zenith-stems.lock")).ok()
}

/// One mixer at a time: asks a running one to stop and waits for it. The lock lasts as long as this process.
pub fn take_over(home: &Path) -> Option<Asked> {
    let one = lock(home)?;
    let socket = dir(home).join("zenith-stems.sock");
    if one.try_lock().is_err() {
        let _ = UnixStream::connect(&socket);
        if !(0..400).any(|_| {
            thread::sleep(Duration::from_millis(10));
            one.try_lock().is_ok()
        }) {
            return None;
        }
    }
    std::mem::forget(one);
    let _ = std::fs::remove_file(&socket);
    UnixListener::bind(&socket).ok().map(Asked)
}

/// Starts a process that outlives this one and then gives the app its output back.
/// Its input is a pipe that closes when this process is gone, however it went.
pub fn guard_me() {
    let Ok(me) = env::current_exe() else { return };
    let made = Command::new(me).arg("guard").stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).process_group(0).spawn();
    if let Ok(mut guard) = made {
        std::mem::forget(guard.stdin.take());
    }
}

pub fn guard(_: Option<&str>, volume: &PathBuf) {
    let _ = std::io::stdin().read_to_end(&mut Vec::new());
    let Some(home) = volume.parent() else { return };
    // [cheesecake] a newer mixer holds the lock and has repaired things itself
    let Some(one) = lock(home) else { return };
    if one.try_lock().is_ok() {
        quiet::restore(volume);
    }
}
