// [cheesecake] small Windows services: wake-up notice, one window per data folder, file drag-out
use std::{ffi::c_void, path::Path};

use windows::{
    Win32::{
        Foundation::{
            CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE, HWND, LPARAM, LRESULT, RECT,
            WPARAM,
        },
        Graphics::Dwm::{DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute},
        System::{
            Com::IDataObject,
            Ole::{DROPEFFECT_COPY, OleInitialize},
            Power::{DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS, PowerRegisterSuspendResumeNotification},
            Threading::{CreateEventW, INFINITE, SetEvent, WaitForSingleObject},
        },
        UI::{
            Shell::{
                BHID_DataObject, DefSubclassProc, IShellItem, SHCreateItemFromParsingName,
                SHDoDragDrop, SetWindowSubclass,
            },
            WindowsAndMessaging::{
                ASFW_ANY, AllowSetForegroundWindow, DEVICE_NOTIFY_CALLBACK, GW_HWNDPREV,
                GWL_EXSTYLE, GetForegroundWindow, GetWindow, GetWindowLongPtrW, IsIconic,
                IsWindowVisible, PBT_APMRESUMEAUTOMATIC, SC_KEYMENU, WM_SYSCOMMAND, WS_EX_LAYERED,
                WS_EX_TRANSPARENT,
            },
        },
    },
    core::HSTRING,
};

use sha2::{Digest, Sha256};

type Listener = Box<dyn Fn() + Send + Sync>;

unsafe extern "system" fn power(context: *const c_void, kind: u32, _: *const c_void) -> u32 {
    if kind == PBT_APMRESUMEAUTOMATIC {
        // SAFETY: `on_resume` leaked this listener, so it lives as long as the app.
        unsafe { (*context.cast::<Listener>())() };
    }
    0
}

pub fn on_resume(listener: impl Fn() + Send + Sync + 'static) {
    let listener: Listener = Box::new(listener);
    let listener: &Listener = Box::leak(Box::new(listener));
    let request = DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS {
        Callback: Some(power),
        Context: std::ptr::from_ref(listener).cast_mut().cast(),
    };
    let mut registration = std::ptr::null_mut();
    // SAFETY: Windows copies the request; the listener is never freed.
    let _ = unsafe {
        PowerRegisterSuspendResumeNotification(
            DEVICE_NOTIFY_CALLBACK,
            HANDLE((&raw const request).cast_mut().cast()),
            &mut registration,
        )
    };
}

/// Held while this copy of the app owns its data folder.
pub struct Single(HANDLE);

// SAFETY: an event handle may be used from any thread.
unsafe impl Send for Single {}

impl Single {
    /// `None` when another copy already has `home` open; that copy is asked to show itself.
    pub fn claim(home: &Path) -> Option<Self> {
        let folder = home.to_string_lossy().replace('/', "\\").to_lowercase();
        let id = Sha256::digest(folder.as_bytes())[..8]
            .iter()
            .fold(String::new(), |id, byte| format!("{id}{byte:02x}"));
        let name = HSTRING::from(format!("Local\\t3-zenith-{id}"));
        // SAFETY: plain calls; the handle is closed here or kept in `Single`.
        unsafe {
            // [cheesecake] no event at all: carry on, the server still guards the folder
            let event = CreateEventW(None, false, false, &name).unwrap_or_default();
            if !event.is_invalid() && GetLastError() == ERROR_ALREADY_EXISTS {
                let _ = AllowSetForegroundWindow(ASFW_ANY);
                let _ = SetEvent(event);
                let _ = CloseHandle(event);
                return None;
            }
            Some(Self(event))
        }
    }

    /// Calls `show` each time the app is opened again.
    pub fn on_second(self, show: impl Fn() + Send + 'static) {
        if self.0.is_invalid() {
            return;
        }
        std::thread::spawn(move || {
            let single = self;
            // SAFETY: the handle stays open until the app ends.
            while unsafe { WaitForSingleObject(single.0, INFINITE) }.0 == 0 {
                show();
            }
        });
    }
}

unsafe extern "system" fn frame(
    window: HWND,
    message: u32,
    wide: WPARAM,
    long: LPARAM,
    _: usize,
    _: usize,
) -> LRESULT {
    // [cheesecake] Alt+Space still arrives with the space in `long`
    if message == WM_SYSCOMMAND && wide.0 & 0xFFF0 == SC_KEYMENU as usize && long.0 == 0 {
        return LRESULT(0);
    }
    // SAFETY: passes on the message just received.
    unsafe { DefSubclassProc(window, message, wide, long) }
}

/// Without this, a tap on Alt opens a menu bar we do not have and the window waits for it.
pub fn ignore_lone_alt(window: isize) {
    // SAFETY: called on the window's own thread; `frame` lives as long as the app.
    let _ = unsafe { SetWindowSubclass(HWND(window as *mut _), Some(frame), 1, 0) };
}

/// Runs until the file is dropped or the drag is cancelled; call it on the window's thread.
pub fn drag_file(window: isize, path: &Path) -> bool {
    if !path.is_absolute() || !path.exists() {
        return false;
    }
    // SAFETY: COM calls on the window's own thread.
    let dragged = unsafe {
        let _ = OleInitialize(None);
        SHCreateItemFromParsingName::<_, _, IShellItem>(&HSTRING::from(path), None)
            .and_then(|item| item.BindToHandler::<_, IDataObject>(None, &BHID_DataObject))
            .and_then(|data| {
                SHDoDragDrop(Some(HWND(window as *mut _)), &data, None, DROPEFFECT_COPY)
            })
    };
    dragged.is_ok()
}

/// Another window hides all of this one: other programs' windows above it, one of which is as large.
pub fn covered(hwnd: isize) -> bool {
    let own = HWND(hwnd as _);
    if unsafe { GetForegroundWindow() } == own {
        return false;
    }
    let bounds = |of: HWND| {
        let mut rect = RECT::default();
        unsafe {
            DwmGetWindowAttribute(
                of,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                (&raw mut rect).cast(),
                size_of::<RECT>() as u32,
            )
        }
        .ok()
        .map(|()| rect)
    };
    let cloaked = |of: HWND| {
        let mut why = 0u32;
        let _ = unsafe {
            DwmGetWindowAttribute(
                of,
                DWMWA_CLOAKED,
                (&raw mut why).cast(),
                size_of::<u32>() as u32,
            )
        };
        why != 0
    };
    // [cheesecake] on another virtual desktop
    if cloaked(own) {
        return true;
    }
    let Some(ours) = bounds(own) else {
        return false;
    };
    let mut above = own;
    // [cheesecake] a limit, as the order may change while it is read
    for _ in 0..500 {
        let Ok(next) = (unsafe { GetWindow(above, GW_HWNDPREV) }) else {
            return false;
        };
        above = next;
        let style = unsafe { GetWindowLongPtrW(above, GWL_EXSTYLE) } as u32;
        // [cheesecake] layered windows may be see-through
        if style & (WS_EX_LAYERED | WS_EX_TRANSPARENT).0 != 0
            || !unsafe { IsWindowVisible(above) }.as_bool()
            || unsafe { IsIconic(above) }.as_bool()
            || cloaked(above)
        {
            continue;
        }
        if bounds(above).is_some_and(|it| {
            it.left <= ours.left
                && it.top <= ours.top
                && it.right >= ours.right
                && it.bottom >= ours.bottom
        }) {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    #[test]
    fn a_folder_has_one_owner() {
        let home = std::env::temp_dir().join("t3-zenith-single-test");
        let (told, second) = std::sync::mpsc::channel();
        let first = Single::claim(&home).unwrap();
        first.on_second(move || told.send(()).unwrap());
        assert!(Single::claim(&home).is_none());
        second
            .recv_timeout(std::time::Duration::from_secs(2))
            .unwrap();
        assert!(Single::claim(&home.join("other")).is_some());
    }

    #[test]
    fn only_waking_up_is_reported() {
        static SEEN: AtomicU32 = AtomicU32::new(0);
        let listener: Listener = Box::new(|| {
            SEEN.fetch_add(1, Ordering::Relaxed);
        });
        let context = (&raw const listener).cast();
        // SAFETY: the listener outlives both calls.
        unsafe {
            power(context, 4, std::ptr::null());
            power(context, PBT_APMRESUMEAUTOMATIC, std::ptr::null());
        }
        assert_eq!(SEEN.load(Ordering::Relaxed), 1);
    }
}
