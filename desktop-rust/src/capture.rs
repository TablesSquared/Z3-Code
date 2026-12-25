// [cheesecake] window captures for the composer; the shortcut thread starts when switched on
use std::{
    fs,
    path::PathBuf,
    sync::{Arc, Mutex, Weak},
    thread,
    time::{Duration, Instant},
};

use serde_json::{Value, json};
use windows::Win32::{
    Foundation::HWND, System::SystemInformation::GetSystemTime,
    UI::WindowsAndMessaging::GetForegroundWindow,
};

use crate::{
    keys::{Keys, Shortcut},
    picture,
    store::encode64,
};

const COOLDOWN: Duration = Duration::from_millis(200);
const TAKEN: &str = "This shortcut is already used by the system or another app.";

pub enum Notice {
    Event(Value),
    Reveal,
}

#[derive(Default)]
struct State {
    enabled: bool,
    shortcut: Value,
    registered: bool,
    shortcut_message: Option<String>,
    message: Option<String>,
    suppressed: bool,
    busy: bool,
    last: Option<Instant>,
}

pub struct Capture {
    folder: PathBuf,
    notify: Box<dyn Fn(Notice) + Send + Sync>,
    state: Mutex<State>,
    keys: Mutex<Option<Keys>>,
    me: Weak<Self>,
}

impl Capture {
    pub fn new(folder: PathBuf, notify: impl Fn(Notice) + Send + Sync + 'static) -> Arc<Self> {
        Arc::new_cyclic(|me| Self {
            folder,
            notify: Box::new(notify),
            state: Mutex::default(),
            keys: Mutex::default(),
            me: me.clone(),
        })
    }

    fn event(&self, kind: &str, id: Option<&str>) {
        let mut event = json!({ "type": kind });
        if let Some(id) = id {
            event["id"] = json!(id);
        }
        (self.notify)(Notice::Event(event));
    }

    fn with_keys<T>(&self, run: impl FnOnce(&Keys) -> T) -> Result<T, String> {
        let mut keys = self.keys.lock().unwrap();
        if keys.is_none() {
            let me = self.me.clone();
            *keys = Some(Keys::start(move || {
                if let Some(me) = me.upgrade() {
                    me.pressed();
                }
            })?);
        }
        Ok(run(keys.as_ref().expect("just started")))
    }

    pub fn apply(&self, settings: &Value) {
        let enabled = settings["snapShotEnabled"] == true;
        let shortcut = match &settings["snapShotShortcut"] {
            Value::Null => json!({ "kind": "both-shift-keys" }),
            shortcut => shortcut.clone(),
        };
        {
            let mut state = self.state.lock().unwrap();
            if state.enabled == enabled && state.shortcut == shortcut {
                return;
            }
            let was_off = !state.enabled;
            state.enabled = enabled;
            state.shortcut = shortcut.clone();
            if was_off && !enabled {
                return;
            }
        }
        let parsed = enabled.then(|| Shortcut::parse(&shortcut)).flatten();
        let held = self.with_keys(|keys| keys.set(parsed));
        {
            let mut state = self.state.lock().unwrap();
            state.registered = parsed.is_some() && held == Ok(true);
            state.message = None;
            state.shortcut_message = match held {
                _ if !enabled => None,
                Err(error) => Some(error),
                Ok(_) if state.registered => pair_message(&shortcut),
                Ok(_) => Some(TAKEN.into()),
            };
        }
        self.event("shortcut-changed", None);
    }

    pub fn state(&self) -> Value {
        let state = self.state.lock().unwrap();
        json!({
            "mode": "direct",
            "windows": true,
            "shortcut": state.shortcut,
            "shortcutRegistered": state.registered,
            "shortcutMessage": state.shortcut_message,
            "message": state.message,
        })
    }

    pub fn check(&self, shortcut: &Value) -> Result<Value, String> {
        let conflict = conflict(shortcut).map(str::to_owned);
        let (available, message) = match Shortcut::parse(shortcut) {
            _ if conflict.is_some() => (false, conflict),
            None => (false, Some("Windows cannot use this shortcut.".into())),
            Some(parsed) if self.with_keys(|keys| keys.probe(parsed))? => {
                (true, pair_message(shortcut))
            }
            Some(_) => (false, Some(TAKEN.into())),
        };
        Ok(json!({ "available": available, "message": message }))
    }

    pub fn suppress(&self, on: bool) {
        self.state.lock().unwrap().suppressed = on;
    }

    fn pressed(&self) {
        // SAFETY: returns a handle that later calls check again.
        let window = unsafe { GetForegroundWindow() };
        {
            let mut state = self.state.lock().unwrap();
            let early = state.last.is_some_and(|last| last.elapsed() < COOLDOWN);
            if !state.enabled || state.suppressed || state.busy || early {
                return;
            }
            state.busy = true;
            state.last = Some(Instant::now());
        }
        let (Some(me), window) = (self.me.upgrade(), window.0 as usize) else {
            return;
        };
        thread::spawn(move || {
            let id = crate::server::secret().map(|id| id[..32].to_owned());
            let result = id.and_then(|id| {
                me.event("requested", Some(&id));
                me.take(&id, HWND(window as *mut _))
                    .inspect(|()| me.event("ready", Some(&id)))
                    .inspect_err(|_| {
                        me.remove(&id);
                        me.event("failed", Some(&id));
                    })
            });
            let mut state = me.state.lock().unwrap();
            state.busy = false;
            state.message = result.err();
        });
    }

    fn take(&self, id: &str, window: HWND) -> Result<(), String> {
        let title = picture::title(window);
        let program = picture::program(window);
        let png = picture::window(window)?;
        (self.notify)(Notice::Reveal);
        let at = now();
        let name = program.as_deref().map(picture::program_name);
        let mut item = json!({
            "id": id,
            "name": format!("window-{}.png", at.replace(':', "-")),
            "mimeType": "image/png",
            "sizeBytes": png.len(),
            "source": {
                "kind": "snap-shot",
                "capturedAt": at,
                "appName": name.and_then(|n| short(&n, 255)).unwrap_or("Window".into()),
                "windowTitle": short(&title, 1000).unwrap_or_default(),
            },
        });
        if let Some(icon) = program.as_deref().and_then(picture::icon) {
            let url = format!("data:image/png;base64,{}", encode64(&icon));
            if url.len() <= 100_000 {
                item["source"]["appIconDataUrl"] = json!(url);
            }
        }
        fs::create_dir_all(&self.folder)
            .and_then(|()| fs::write(self.folder.join(format!("{id}.png")), png))
            .map_err(|e| e.to_string())?;
        crate::store::write(
            &self.folder.join(format!("{id}.json")),
            item.to_string().as_bytes(),
        )
    }

    fn item(&self, id: &str) -> Option<Value> {
        let text = fs::read_to_string(self.folder.join(format!("{id}.json"))).ok()?;
        serde_json::from_str(&text).ok()
    }

    pub fn list(&self) -> Value {
        let Ok(files) = fs::read_dir(&self.folder) else {
            return json!([]);
        };
        let mut items: Vec<Value> = files
            .flatten()
            .filter_map(|file| {
                let name = file.file_name().into_string().ok()?;
                self.item(name.strip_suffix(".json")?)
            })
            .collect();
        items.sort_by_key(|item| item["source"]["capturedAt"].to_string());
        json!(items)
    }

    pub fn read(&self, id: &str) -> Result<Value, String> {
        let gone = || "This capture is no longer available.".to_owned();
        let mut item = is_id(id)
            .then(|| self.item(id))
            .flatten()
            .ok_or_else(gone)?;
        let png = fs::read(self.folder.join(format!("{id}.png"))).map_err(|_| gone())?;
        item["dataUrl"] = json!(format!("data:image/png;base64,{}", encode64(&png)));
        Ok(item)
    }

    /// The page has the picture now, so our copy goes.
    pub fn remove(&self, id: &str) {
        if is_id(id) {
            for kind in ["json", "png"] {
                let _ = fs::remove_file(self.folder.join(format!("{id}.{kind}")));
            }
        }
    }
}

// [cheesecake] an id becomes a file name, so nothing else may pass
fn is_id(id: &str) -> bool {
    (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

fn short(text: &str, limit: usize) -> Option<String> {
    let mut units = 0;
    let cut: String = text
        .trim()
        .chars()
        .take_while(|c| {
            units += c.len_utf16();
            units <= limit
        })
        .collect();
    let cut = cut.trim();
    (!cut.is_empty()).then(|| cut.to_owned())
}

fn now() -> String {
    // SAFETY: takes nothing and returns plain numbers.
    let t = unsafe { GetSystemTime() };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond, t.wMilliseconds
    )
}

fn pair_message(shortcut: &Value) -> Option<String> {
    let modifier = match shortcut["kind"].as_str()? {
        "both-shift-keys" => "shift",
        _ => shortcut["modifier"].as_str()?,
    };
    let (label, more) = match modifier {
        "meta" => ("Super", " This key can also open the system's own menu."),
        "alt" => ("Alt", " This key can also activate app menu bars."),
        "control" => ("Ctrl", ""),
        _ => ("Shift", ""),
    };
    Some(format!(
        "{label} + {label} is observed and cannot be reserved exclusively.{more}"
    ))
}

// [cheesecake] same refusals as T3: these would break typing, copying or terminals
fn conflict(shortcut: &Value) -> Option<&'static str> {
    let on = |name: &str| shortcut[name] == true;
    let used = ["modKey", "metaKey", "ctrlKey", "altKey", "shiftKey"]
        .iter()
        .filter(|name| on(name))
        .count();
    if used != 1 {
        return None;
    }
    let key = shortcut["key"].as_str()?;
    if on("shiftKey") {
        Some("Shift combinations are used for typing and text selection. Add another modifier.")
    } else if on("modKey") && key.len() == 1 && "acfnopqstvwxz".contains(key) {
        Some("Most apps already use this shortcut.")
    } else if on("ctrlKey") && matches!(key, "c" | "d" | "z") {
        Some("This shortcut controls running commands in terminals.")
    } else if on("altKey") && key == "tab" {
        Some("The system uses Alt+Tab to switch apps.")
    } else if on("metaKey") && matches!(key, "l" | " ") {
        Some("The system already uses this shortcut.")
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_cannot_leave_the_folder() {
        assert!(is_id("0a1b-22"));
        assert!(!is_id("../window"));
        assert!(!is_id(""));
        assert!(!is_id(&"a".repeat(65)));
    }

    #[test]
    fn names_are_cut_by_utf16_length() {
        assert_eq!(short("  ab  ", 255).as_deref(), Some("ab"));
        assert_eq!(short("😀😀", 3).as_deref(), Some("😀"));
        assert_eq!(short("   ", 5), None);
    }

    #[test]
    fn typing_shortcuts_are_refused() {
        assert!(conflict(&json!({ "key": "c", "modKey": true })).is_some());
        assert!(conflict(&json!({ "key": "a", "shiftKey": true })).is_some());
        assert!(conflict(&json!({ "key": "c", "modKey": true, "altKey": true })).is_none());
    }
}
