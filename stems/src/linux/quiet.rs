//! Keeps the app silent by moving its streams to our silent output. Where they came from is on
//! disk before the first one is moved, so any later start can move them back.
use crate::audio::{SINK, inputs, pactl, real_output, silent_sink, sinks};
use std::{fs, path::PathBuf};

pub struct Quiet {
    app: String,
    file: PathBuf,
    /// Only for the Windows volume trick.
    pub before: f32,
    /// The silent output is passed on to the speakers as it is, until the mix is there.
    bridged: bool,
    /// The file says where the app came from.
    noted: bool,
}

impl Quiet {
    pub fn new(app: &str, file: PathBuf) -> Self {
        let _ = silent_sink();
        // [cheesecake] there from the start: a new stream may go to the silent output by itself
        let _ = fs::write(&file, format!("{app}\n\n"));
        let mut quiet = Self { app: app.into(), file, before: 1.0, bridged: false, noted: false };
        quiet.hush();
        if let Ok(to) = real_output() {
            let from = format!("source={SINK}.monitor");
            let to = format!("sink={to}");
            quiet.bridged = pactl(&["load-module", "module-loopback", &from, &to, "latency_msec=40", "source_dont_move=true", "sink_dont_move=true"]).is_ok();
        }
        quiet
    }

    fn hush(&mut self) {
        let (Ok(sinks), Ok(inputs)) = (sinks(), inputs()) else { return };
        let Some(ours) = sinks.iter().find(|s| s.1 == SINK).map(|s| s.0) else { return };
        for input in inputs.iter().filter(|i| i.of(&self.app) && i.sink != ours) {
            if !self.noted {
                // [cheesecake] empty: it was on the default output, so it goes back to whatever that is then
                let was = sinks.iter().find(|s| s.0 == input.sink).map_or("", |s| &s.1);
                let was = if real_output().is_ok_and(|d| d == was) { "" } else { was };
                if fs::write(&self.file, format!("{}\n{was}\n", self.app)).is_err() {
                    return;
                }
                self.noted = true;
            }
            let _ = pactl(&["move-sink-input", &input.id.to_string(), SINK]);
        }
    }

    /// Ends the bridge and looks for new streams of the app.
    pub fn scan(&mut self) {
        if self.bridged {
            unload("module-loopback");
            self.bridged = false;
        }
        self.hush();
    }

    pub fn check(&mut self) -> bool {
        true
    }

    pub fn lost(&self) -> bool {
        false
    }

    pub fn restore(&mut self) {
        restore(&self.file);
    }
}

impl Drop for Quiet {
    fn drop(&mut self) {
        self.restore();
    }
}

/// Removes what we loaded into the sound server, of one kind.
fn unload(kind: &str) {
    let Ok(all) = pactl(&["list", "short", "modules"]) else { return };
    for line in all.lines() {
        let mut parts = line.split('\t');
        let (Some(id), Some(name), Some(with)) = (parts.next(), parts.next(), parts.next()) else { continue };
        if name == kind && with.contains(SINK) {
            let _ = pactl(&["unload-module", id]);
        }
    }
}

/// Moves what an earlier run left in the silent output back and removes that output.
pub fn restore(file: &PathBuf) {
    let Ok(sinks) = sinks() else { return };
    if let Some(ours) = sinks.iter().find(|s| s.1 == SINK).map(|s| s.0) {
        let was = fs::read_to_string(file).ok().and_then(|t| t.lines().nth(1).map(str::to_owned));
        let to = was.filter(|w| sinks.iter().any(|s| s.1 == *w)).or_else(|| real_output().ok());
        if let (Some(to), Ok(inputs)) = (to, inputs()) {
            for input in inputs.iter().filter(|i| i.sink == ours) {
                let _ = pactl(&["move-sink-input", &input.id.to_string(), &to]);
            }
        }
    }
    unload("module-loopback");
    unload("module-null-sink");
    let _ = fs::remove_file(file);
}
