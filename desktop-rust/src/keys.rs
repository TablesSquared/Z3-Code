// [cheesecake] global capture shortcut; its thread sleeps until Windows sends a key
use std::{
    sync::mpsc::{self, Receiver, Sender},
    thread,
};

use serde_json::Value;
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, WPARAM},
        System::Threading::GetCurrentThreadId,
        UI::{
            Input::{
                GetRawInputData, HRAWINPUT,
                KeyboardAndMouse::{
                    GetAsyncKeyState, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT,
                    MOD_SHIFT, MOD_WIN, RegisterHotKey, UnregisterHotKey, VkKeyScanW,
                },
                RAWINPUT, RAWINPUTDEVICE, RAWINPUTHEADER, RID_INPUT, RIDEV_INPUTSINK, RIDEV_REMOVE,
                RIM_TYPEKEYBOARD, RegisterRawInputDevices,
            },
            WindowsAndMessaging::{
                CreateWindowExW, DispatchMessageW, GetMessageW, HWND_MESSAGE, MSG,
                PostThreadMessageW, WINDOW_EX_STYLE, WINDOW_STYLE, WM_APP, WM_HOTKEY, WM_INPUT,
            },
        },
    },
    core::w,
};

const LIVE: i32 = 1;
const PROBE: i32 = 2;
const RELEASED: u16 = 1;
const EXTENDED: u16 = 2;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Shortcut {
    /// Left and right key codes of one modifier.
    Pair(u16, u16),
    Chord(HOT_KEY_MODIFIERS, u32),
}

impl Shortcut {
    pub fn parse(value: &Value) -> Option<Self> {
        if value["kind"] == "both-shift-keys" {
            return Some(Self::Pair(0xA0, 0xA1));
        }
        if value["kind"] == "modifier-pair" {
            return Some(match value["modifier"].as_str()? {
                "shift" => Self::Pair(0xA0, 0xA1),
                "control" => Self::Pair(0xA2, 0xA3),
                "alt" => Self::Pair(0xA4, 0xA5),
                "meta" => Self::Pair(0x5B, 0x5C),
                _ => return None,
            });
        }
        let mut modifiers = MOD_NOREPEAT;
        for (names, flag) in [
            (["ctrlKey", "modKey"], MOD_CONTROL),
            (["metaKey", "metaKey"], MOD_WIN),
            (["altKey", "altKey"], MOD_ALT),
            (["shiftKey", "shiftKey"], MOD_SHIFT),
        ] {
            if names.iter().any(|name| value[name] == true) {
                modifiers |= flag;
            }
        }
        let code = key_code(value["key"].as_str()?)?;
        (modifiers != MOD_NOREPEAT).then_some(Self::Chord(modifiers, code))
    }
}

fn key_code(key: &str) -> Option<u32> {
    Some(match key {
        "enter" => 0x0D,
        "tab" => 0x09,
        "backspace" => 0x08,
        "escape" => 0x1B,
        "pageup" => 0x21,
        "pagedown" => 0x22,
        "end" => 0x23,
        "home" => 0x24,
        "arrowleft" => 0x25,
        "arrowup" => 0x26,
        "arrowright" => 0x27,
        "arrowdown" => 0x28,
        "printscreen" => 0x2C,
        "insert" => 0x2D,
        "delete" => 0x2E,
        _ => {
            if let Some(n) = key.strip_prefix('f').and_then(|n| n.parse::<u32>().ok()) {
                return (1..=24).contains(&n).then_some(0x6F + n);
            }
            let mut units = key.encode_utf16();
            let (unit, None) = (units.next()?, units.next()) else {
                return None;
            };
            // SAFETY: takes and returns plain numbers.
            let code = unsafe { VkKeyScanW(unit) };
            return (code != -1).then_some(u32::from(code as u16 & 0xFF));
        }
    })
}

/// Watches for both halves of a modifier held together, with nothing typed in between.
struct Pair {
    keys: [u16; 2],
    down: [bool; 2],
    spent: bool,
}

impl Pair {
    fn new(left: u16, right: u16) -> Self {
        Self {
            keys: [left, right],
            down: [false; 2],
            spent: false,
        }
    }

    /// `held` asks Windows about the other half: a release is never seen on the lock screen.
    fn press(&mut self, key: u16, released: bool, held: impl Fn(u16) -> bool) -> bool {
        let Some(side) = self.keys.iter().position(|k| *k == key) else {
            self.spent |= !released && !(0xA0..=0xA5).contains(&key) && !matches!(key, 0x5B | 0x5C);
            return false;
        };
        let other = 1 - side;
        self.down[side] = !released;
        self.down[other] &= held(self.keys[other]);
        // [cheesecake] a fresh first half forgets whatever was typed before it
        if !self.down[other] {
            self.spent = false;
        }
        let fire = self.down == [true; 2] && !self.spent;
        self.spent |= fire;
        fire
    }
}

// [cheesecake] raw input names both halves alike; the scan code tells them apart
fn sided(key: u16, scan: u16, flags: u16) -> Option<u16> {
    let right = u16::from(flags & EXTENDED != 0);
    Some(match key {
        0xFF => return None,
        0x10 => 0xA0 + u16::from(scan == 0x36),
        0x11 => 0xA2 + right,
        0x12 => 0xA4 + right,
        _ => key,
    })
}

enum Command {
    Set(Option<Shortcut>, Sender<bool>),
    Probe(Shortcut, Sender<bool>),
}

pub struct Keys {
    commands: Sender<Command>,
    thread: u32,
}

impl Keys {
    pub fn start(pressed: impl Fn() + Send + 'static) -> Result<Self, String> {
        let (commands, inbox) = mpsc::channel();
        let (ready, started) = mpsc::channel();
        thread::spawn(move || match Input::open() {
            Ok(input) => {
                // SAFETY: returns this thread's number.
                let _ = ready.send(Ok(unsafe { GetCurrentThreadId() }));
                input.run(&inbox, &pressed);
            }
            Err(error) => drop(ready.send(Err(error.to_string()))),
        });
        let thread = started.recv().map_err(|e| e.to_string())??;
        Ok(Self { commands, thread })
    }

    pub fn set(&self, shortcut: Option<Shortcut>) -> bool {
        self.ask(|reply| Command::Set(shortcut, reply))
    }

    pub fn probe(&self, shortcut: Shortcut) -> bool {
        self.ask(|reply| Command::Probe(shortcut, reply))
    }

    fn ask(&self, command: impl FnOnce(Sender<bool>) -> Command) -> bool {
        let (reply, answer) = mpsc::channel();
        // SAFETY: posts a message without pointers.
        self.commands.send(command(reply)).is_ok()
            && unsafe { PostThreadMessageW(self.thread, WM_APP, WPARAM(0), LPARAM(0)) }.is_ok()
            && answer.recv().unwrap_or(false)
    }
}

struct Input {
    window: HWND,
    current: Option<Shortcut>,
    pair: Option<Pair>,
}

impl Input {
    fn open() -> windows::core::Result<Self> {
        // SAFETY: a system class and a message-only parent; no pointers are kept.
        let window = unsafe {
            CreateWindowExW(
                WINDOW_EX_STYLE(0),
                w!("STATIC"),
                None,
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                Some(HWND_MESSAGE),
                None,
                None,
                None,
            )?
        };
        Ok(Self {
            window,
            current: None,
            pair: None,
        })
    }

    fn run(mut self, inbox: &Receiver<Command>, pressed: &impl Fn()) {
        let mut message = MSG::default();
        // SAFETY: `message` is valid for each call, on the thread that owns the window.
        while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
            match message.message {
                WM_APP => {
                    for command in inbox.try_iter() {
                        match command {
                            Command::Set(shortcut, reply) => {
                                let _ = reply.send(self.set(shortcut));
                            }
                            Command::Probe(shortcut, reply) => {
                                let _ = reply.send(self.probe(shortcut));
                            }
                        }
                    }
                }
                WM_HOTKEY if message.wParam.0 == LIVE as usize => pressed(),
                WM_INPUT => {
                    if self.typed(HRAWINPUT(message.lParam.0 as *mut _)) {
                        pressed();
                    }
                    // SAFETY: Windows frees the input in the default handler.
                    unsafe { DispatchMessageW(&message) };
                }
                // SAFETY: passes on the message just received.
                _ => drop(unsafe { DispatchMessageW(&message) }),
            }
        }
    }

    fn set(&mut self, shortcut: Option<Shortcut>) -> bool {
        match self.current.take() {
            Some(Shortcut::Pair(..)) => {
                self.pair = None;
                let _ = self.listen(false);
            }
            // SAFETY: the shortcut belongs to this window.
            Some(Shortcut::Chord(..)) => {
                drop(unsafe { UnregisterHotKey(Some(self.window), LIVE) });
            }
            None => {}
        }
        let done = match shortcut {
            None => true,
            Some(Shortcut::Pair(left, right)) => {
                self.pair = Some(Pair::new(left, right));
                self.listen(true).is_ok()
            }
            Some(Shortcut::Chord(modifiers, key)) => self.hold(LIVE, modifiers, key),
        };
        if done {
            self.current = shortcut;
        }
        done
    }

    fn probe(&self, shortcut: Shortcut) -> bool {
        if self.current == Some(shortcut) {
            return true;
        }
        let Shortcut::Chord(modifiers, key) = shortcut else {
            return true;
        };
        let free = self.hold(PROBE, modifiers, key);
        if free {
            // SAFETY: registered just above.
            let _ = unsafe { UnregisterHotKey(Some(self.window), PROBE) };
        }
        free
    }

    fn hold(&self, id: i32, modifiers: HOT_KEY_MODIFIERS, key: u32) -> bool {
        // SAFETY: the window belongs to this thread.
        unsafe { RegisterHotKey(Some(self.window), id, modifiers, key) }.is_ok()
    }

    fn listen(&self, on: bool) -> windows::core::Result<()> {
        let device = RAWINPUTDEVICE {
            usUsagePage: 1,
            usUsage: 6,
            dwFlags: if on { RIDEV_INPUTSINK } else { RIDEV_REMOVE },
            hwndTarget: if on { self.window } else { HWND::default() },
        };
        // SAFETY: the size matches the one device passed.
        unsafe { RegisterRawInputDevices(&[device], size_of::<RAWINPUTDEVICE>() as u32) }
    }

    fn typed(&mut self, handle: HRAWINPUT) -> bool {
        let Some(pair) = &mut self.pair else {
            return false;
        };
        let mut input = RAWINPUT::default();
        let mut size = size_of::<RAWINPUT>() as u32;
        // SAFETY: `size` is the size of `input`; the keyboard part is read only for a keyboard.
        let key = unsafe {
            let read = GetRawInputData(
                handle,
                RID_INPUT,
                Some((&raw mut input).cast()),
                &mut size,
                size_of::<RAWINPUTHEADER>() as u32,
            );
            if read == u32::MAX || input.header.dwType != RIM_TYPEKEYBOARD.0 {
                return false;
            }
            input.data.keyboard
        };
        let Some(code) = sided(key.VKey, key.MakeCode, key.Flags) else {
            return false;
        };
        // SAFETY: takes and returns plain numbers.
        let held = |key: u16| unsafe { GetAsyncKeyState(i32::from(key)) } < 0;
        pair.press(code, key.Flags & RELEASED != 0, held)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const L: u16 = 0xA0;
    const R: u16 = 0xA1;

    #[test]
    fn both_halves_fire_once() {
        let mut pair = Pair::new(L, R);
        assert!(!pair.press(L, false, |_| false));
        assert!(pair.press(R, false, |_| true));
        assert!(!pair.press(R, false, |_| true));
        assert!(!pair.press(R, true, |_| true));
        assert!(!pair.press(R, false, |_| true));
        assert!(!pair.press(R, true, |_| true));
        assert!(!pair.press(L, true, |_| false));
        assert!(!pair.press(R, false, |_| false));
        assert!(pair.press(L, false, |_| true));
    }

    #[test]
    fn typing_or_a_lost_release_does_not_fire() {
        let mut pair = Pair::new(L, R);
        assert!(!pair.press(L, false, |_| false));
        assert!(!pair.press(0x41, false, |_| true));
        assert!(!pair.press(R, false, |_| true));
        let mut pair = Pair::new(L, R);
        assert!(!pair.press(L, false, |_| false));
        assert!(!pair.press(R, false, |_| false));
    }

    #[test]
    fn typing_before_the_pair_does_not_block_it() {
        let mut pair = Pair::new(L, R);
        assert!(!pair.press(0x41, false, |_| false));
        assert!(!pair.press(0x41, true, |_| false));
        assert!(!pair.press(L, false, |_| false));
        assert!(pair.press(R, false, |_| true));
    }

    #[test]
    fn shortcuts_are_read_from_settings() {
        assert_eq!(
            Shortcut::parse(&json!({ "kind": "both-shift-keys" })),
            Some(Shortcut::Pair(L, R))
        );
        assert_eq!(
            Shortcut::parse(&json!({ "key": "f9", "modKey": true, "shiftKey": true })),
            Some(Shortcut::Chord(
                MOD_NOREPEAT | MOD_CONTROL | MOD_SHIFT,
                0x78
            ))
        );
        assert_eq!(Shortcut::parse(&json!({ "key": "a" })), None);
        assert_eq!(Shortcut::parse(&json!({ "kind": "other" })), None);
    }
}
