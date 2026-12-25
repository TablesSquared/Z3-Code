use crate::audio::{LOW, set_volume, volume, volumes};
use std::{fs, path::PathBuf};
use windows::Win32::Media::Audio::ISimpleAudioVolume;

/// Below this a volume is one we set.
const OURS: f32 = LOW * 2.0;

/// Keeps an app silent and knows how loud it was. The old volume is on disk
/// before the app is touched, so any later start can put it back.
pub struct Quiet {
    app: String,
    file: PathBuf,
    held: Vec<(String, ISimpleAudioVolume)>,
    pub before: f32,
    fights: u32,
}

impl Quiet {
    pub fn new(app: &str, file: PathBuf) -> Self {
        let before = saved(&file).filter(|s| s.0 == app).map_or(1.0, |s| s.1);
        Self { app: app.into(), file, held: Vec::new(), before, fights: 0 }
    }

    fn save(&self) {
        let _ = fs::write(&self.file, format!("{}\n{}\n", self.app, self.before));
    }

    /// Looks for new sounds of the app and turns them down.
    pub fn scan(&mut self) {
        let Ok(now) = volumes(&self.app) else { return };
        for (key, control) in &now {
            if !self.held.iter().any(|h| h.0 == *key) {
                let v = volume(control);
                if v >= OURS {
                    self.before = v;
                }
                self.save();
                set_volume(control, LOW);
            }
        }
        self.held = now;
    }

    /// True while all known sounds are down. A volume someone else set is the new one to play at.
    pub fn check(&mut self) -> bool {
        let mut down = true;
        for at in 0..self.held.len() {
            let v = volume(&self.held[at].1);
            if (v - LOW).abs() < LOW * 0.02 {
                continue;
            }
            down = false;
            if v >= OURS {
                self.before = v;
                self.save();
            } else {
                self.fights += 1;
            }
            set_volume(&self.held[at].1, LOW);
        }
        down
    }

    /// The app keeps changing its volume back to nothing, so its sound is lost.
    pub fn lost(&self) -> bool {
        self.fights > 20
    }

    pub fn restore(&mut self) {
        for (_, control) in &self.held {
            set_volume(control, self.before);
        }
        self.held.clear();
        restore(&self.file);
    }
}

fn saved(file: &PathBuf) -> Option<(String, f32)> {
    let text = fs::read_to_string(file).ok()?;
    let mut lines = text.lines();
    Some((lines.next()?.into(), lines.next()?.parse().ok()?))
}

/// Puts back what an earlier run left turned down. The file stays until the app is there to restore.
pub fn restore(file: &PathBuf) {
    let Some((app, before)) = saved(file) else { return };
    let Ok(now) = volumes(&app) else { return };
    for (_, control) in &now {
        if volume(control) < OURS {
            set_volume(control, before);
        }
    }
    if !now.is_empty() {
        let _ = fs::remove_file(file);
    }
}
