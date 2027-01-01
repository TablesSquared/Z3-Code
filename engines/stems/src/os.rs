//! What only Windows does: the one-mixer rule and the guard process.
use crate::quiet;
use std::{env, os::windows::process::CommandExt, path::{Path, PathBuf}, process::Command};
use windows::{
    Win32::{
        Foundation::{HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0},
        System::Threading::*,
    },
    core::w,
};

/// Share of the time between two runs that one run may take.
pub const KEEPS_UP: f32 = 0.6;
/// Delay kept for a run that takes longer than the ones at the start.
pub const HEADROOM: f32 = 1.4;
/// The delay grows no further than this.
pub const MOST_DELAY: usize = 2 * crate::audio::RATE as usize;
pub const TOO_SLOW: &str = "This graphics card is too slow for live stems.";

pub fn start() {
    crate::audio::start_com();
}

/// Set when a newer mixer asks this one to stop.
pub struct Asked(usize);

impl Asked {
    pub fn wait(self) {
        unsafe { _ = WaitForSingleObject(HANDLE(self.0 as _), INFINITE) }
    }
}

/// One mixer at a time: asks a running one to stop and waits for it. Gives the event that will ask this one.
pub fn take_over(_home: &Path) -> Option<Asked> {
    unsafe {
        let asked = CreateEventW(None, false, false, w!("Local\\zenith-stems-stop")).ok()?;
        let one = CreateMutexW(None, false, w!("Local\\zenith-stems")).ok()?;
        let free = |ms| matches!(WaitForSingleObject(one, ms), WAIT_OBJECT_0 | WAIT_ABANDONED);
        if !free(0) {
            SetEvent(asked).ok()?;
            if !free(4000) {
                return None;
            }
        }
        ResetEvent(asked).ok()?;
        Some(Asked(asked.0 as usize))
    }
}

/// Starts a process that outlives this one and then puts the volume back.
pub fn guard_me() {
    if let Ok(me) = env::current_exe() {
        let _ = Command::new(me)
            .args(["guard", &std::process::id().to_string()])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .creation_flags((DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP).0)
            .spawn();
    }
}

pub fn guard(id: Option<&str>, volume: &PathBuf) {
    let Some(id) = id.and_then(|a| a.parse().ok()) else { return };
    unsafe {
        if let Ok(engine) = OpenProcess(PROCESS_SYNCHRONIZE, false, id) {
            WaitForSingleObject(engine, INFINITE);
        }
    }
    quiet::restore(volume);
}
