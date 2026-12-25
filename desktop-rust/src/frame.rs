// [cheesecake] the page fills the whole window: Windows keeps the borders, snapping and shadow,
// [cheesecake] the title bar goes, and frame.js draws the three buttons
use std::cell::Cell;

use serde_json::{Value, json};
use windows::{
    Win32::{
        Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM},
        Graphics::Gdi::{CreateSolidBrush, DeleteObject, FillRect, HDC, InvalidateRect},
        System::LibraryLoader::GetModuleHandleW,
        UI::{
            HiDpi::{AdjustWindowRectExForDpi, GetDpiForWindow, GetSystemMetricsForDpi},
            Input::KeyboardAndMouse::{TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT, TrackMouseEvent},
            Shell::{DefSubclassProc, SetWindowSubclass},
            WindowsAndMessaging::{
                CreateWindowExW, DI_NORMAL, DefWindowProcW, DestroyIcon, DestroyWindow, DrawIconEx,
                GW_CHILD, GW_HWNDNEXT, GWL_EXSTYLE, GWL_STYLE, GWLP_USERDATA, GetClientRect,
                GetParent, GetWindow, GetWindowLongPtrW, GetWindowRect, HICON, HTMAXBUTTON, HTTOP,
                HTTOPLEFT, HTTOPRIGHT, HTTRANSPARENT, HWND_TOP, IMAGE_ICON, IsZoomed,
                LR_DEFAULTCOLOR, LoadImageW, NCCALCSIZE_PARAMS, PostMessageW, RegisterClassW,
                SC_MAXIMIZE, SC_MINIMIZE, SC_RESTORE, SM_CXPADDEDBORDER, SM_CYSIZEFRAME,
                SWP_FRAMECHANGED, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
                SWP_NOZORDER, SWP_SHOWWINDOW, SendMessageW, SetWindowLongPtrW, SetWindowPos,
                WINDOW_EX_STYLE, WINDOW_STYLE, WM_CLOSE, WM_ERASEBKGND, WM_NCCALCSIZE,
                WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDBLCLK, WM_NCLBUTTONDOWN, WM_NCLBUTTONUP,
                WM_NCMOUSEMOVE, WM_NCRBUTTONDOWN, WM_NCRBUTTONUP, WM_SIZE, WM_SYSCOMMAND,
                WNDCLASSW, WS_CAPTION, WS_CHILD, WS_CLIPSIBLINGS,
            },
        },
    },
    core::{PCWSTR, w},
};

// [cheesecake] same numbers as frame.js and Electron's bar, in 96 dpi pixels
const BUTTON: i32 = 46;
const BAR: i32 = 40;
const EDGE: i32 = 5;
const LOGO: i32 = 72;
const WM_NCMOUSELEAVE: u32 = 0x02A2;

type Tell = Box<dyn Fn(Value)>;

struct State {
    tell: Tell,
    back: Cell<[u8; 3]>,
    /// Hides the webview until its page has painted.
    logo: Cell<HWND>,
    starting: Cell<bool>,
    /// Over the page's maximize button, so Windows offers its snap layouts there.
    snap: Cell<HWND>,
    /// The top border for resizing; the page covers the real one.
    edge: Cell<HWND>,
    pointer: Cell<u8>,
}

/// One window without a title bar.
pub struct Frame {
    window: HWND,
    state: *const State,
}

impl Frame {
    /// Call before the webview is made. `tell` hears what the page's buttons must show.
    pub fn new(
        window: isize,
        back: [u8; 3],
        starting: bool,
        tell: impl Fn(Value) + 'static,
    ) -> Self {
        let window = HWND(window as *mut _);
        let state = Box::into_raw(Box::new(State {
            tell: Box::new(tell),
            back: Cell::new(back),
            logo: Cell::default(),
            starting: Cell::new(starting),
            snap: Cell::default(),
            edge: Cell::default(),
            pointer: Cell::new(0),
        }));
        // SAFETY: on the window's own thread; `state` is freed at WM_NCDESTROY.
        unsafe {
            let _ = SetWindowSubclass(window, Some(frame), 2, state as usize);
            let flags = SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
            let _ = SetWindowPos(window, None, 0, 0, 0, 0, flags);
        }
        Self { window, state }
    }

    fn state(&self) -> &State {
        // SAFETY: the owner of a `Frame` drops it before its window.
        unsafe { &*self.state }
    }

    /// Call after the webview is made: the two invisible windows go on top of it.
    pub fn cover(&self) {
        let state = self.state();
        state.snap.set(child(self.window, state));
        state.edge.set(child(self.window, state));
        if state.starting.get() {
            self.clip(true);
            state.logo.set(child(self.window, state));
        }
        place(self.window, state);
    }

    pub fn set_back(&self, back: [u8; 3]) {
        self.state().back.set(back);
    }

    /// The page draws from here on.
    pub fn drop_logo(&self) {
        let state = self.state();
        state.starting.set(false);
        // SAFETY: our own child window, on its thread.
        let _ = unsafe { DestroyWindow(state.logo.take()) };
        self.clip(false);
        place(self.window, state);
    }

    // [cheesecake] with the style the webview stays under the logo; without it the webview shows
    // [cheesecake] through the two invisible windows
    fn clip(&self, on: bool) {
        let flags = SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
        // SAFETY: a style change of our own window, found under the two made after it.
        unsafe {
            let mut view = GetWindow(self.window, GW_CHILD).unwrap_or_default();
            let state = self.state();
            while view == state.snap.get() || view == state.edge.get() {
                view = GetWindow(view, GW_HWNDNEXT).unwrap_or_default();
            }
            let bit = WS_CLIPSIBLINGS.0 as isize;
            let style = GetWindowLongPtrW(view, GWL_STYLE);
            let style = if on { style | bit } else { style & !bit };
            SetWindowLongPtrW(view, GWL_STYLE, style);
            let _ = SetWindowPos(view, None, 0, 0, 0, 0, flags);
        }
    }

    /// How much taller the page is than the size the window library asked for.
    pub fn extra_height(&self) -> u32 {
        let (mut plain, mut outer, mut inner) = (RECT::default(), RECT::default(), RECT::default());
        // SAFETY: plain reads of our own window.
        unsafe {
            let style = WINDOW_STYLE(GetWindowLongPtrW(self.window, GWL_STYLE) as u32);
            let more = WINDOW_EX_STYLE(GetWindowLongPtrW(self.window, GWL_EXSTYLE) as u32);
            let dpi = GetDpiForWindow(self.window);
            let _ = AdjustWindowRectExForDpi(&mut plain, style, false, more, dpi);
            let _ = GetWindowRect(self.window, &mut outer);
            let _ = GetClientRect(self.window, &mut inner);
        }
        let border = (outer.bottom - outer.top) - inner.bottom;
        u32::try_from(plain.bottom - plain.top - border).unwrap_or(0)
    }

    pub fn look(&self) -> Value {
        look(self.window, self.state())
    }
}

/// A click on one of the page's window buttons.
pub fn act(window: isize, action: &str) {
    let window = HWND(window as *mut _);
    let (message, command) = match action {
        "minimize" => (WM_SYSCOMMAND, SC_MINIMIZE),
        "maximize" => (WM_SYSCOMMAND, toggle(window)),
        "close" => (WM_CLOSE, 0),
        _ => return,
    };
    // SAFETY: posting to our own window.
    let _ = unsafe { PostMessageW(Some(window), message, WPARAM(command as usize), LPARAM(0)) };
}

fn toggle(window: HWND) -> u32 {
    // SAFETY: a plain read.
    if unsafe { IsZoomed(window) }.as_bool() {
        SC_RESTORE
    } else {
        SC_MAXIMIZE
    }
}

fn has_bar(window: HWND) -> bool {
    // [cheesecake] full screen takes the caption style away
    // SAFETY: a plain read.
    let style = unsafe { GetWindowLongPtrW(window, GWL_STYLE) } as u32;
    style & WS_CAPTION.0 == WS_CAPTION.0
}

fn look(window: HWND, state: &State) -> Value {
    // SAFETY: plain reads.
    let (big, dpi) = unsafe { (IsZoomed(window).as_bool(), GetDpiForWindow(window)) };
    json!({
        "shown": has_bar(window),
        "maximized": big,
        "pointer": state.pointer.get(),
        "scale": f64::from(dpi) / 96.0,
    })
}

fn scaled(window: HWND, size: i32) -> i32 {
    // SAFETY: a plain read.
    (size * unsafe { GetDpiForWindow(window) } as i32 + 48) / 96
}

fn place(window: HWND, state: &State) {
    let (snap, edge) = (state.snap.get(), state.edge.get());
    if snap.is_invalid() || edge.is_invalid() {
        return;
    }
    let mut size = RECT::default();
    let shown = has_bar(window) && !state.starting.get();
    let button = scaled(window, BUTTON);
    // SAFETY: our own windows, on their thread.
    unsafe {
        let _ = GetClientRect(window, &mut size);
        let put = |child, x, wide, high, show| {
            let show = if show { SWP_SHOWWINDOW } else { SWP_HIDEWINDOW };
            let _ = SetWindowPos(
                child,
                Some(HWND_TOP),
                x,
                0,
                wide,
                high,
                show | SWP_NOACTIVATE,
            );
        };
        if state.starting.get() {
            put(state.logo.get(), 0, size.right, size.bottom, true);
        }
        put(
            snap,
            size.right - 2 * button,
            button,
            scaled(window, BAR),
            shown,
        );
        let resizable = shown && !IsZoomed(window).as_bool();
        put(edge, 0, size.right, scaled(window, EDGE), resizable);
    }
}

unsafe extern "system" fn frame(
    window: HWND,
    message: u32,
    wide: WPARAM,
    long: LPARAM,
    _: usize,
    state: usize,
) -> LRESULT {
    let pointer = state as *mut State;
    // SAFETY: messages carry what Windows documents for them, and `state` lives until WM_NCDESTROY.
    unsafe {
        let state = &*pointer;
        match message {
            WM_NCCALCSIZE if wide.0 != 0 && has_bar(window) => {
                let sizes = long.0 as *mut NCCALCSIZE_PARAMS;
                let top = (*sizes).rgrc[0].top;
                let result = DefSubclassProc(window, message, wide, long);
                // [cheesecake] a maximized window hangs over the screen by its border
                let hidden = if IsZoomed(window).as_bool() {
                    let dpi = GetDpiForWindow(window);
                    GetSystemMetricsForDpi(SM_CYSIZEFRAME, dpi)
                        + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi)
                } else {
                    0
                };
                (*sizes).rgrc[0].top = top + hidden;
                result
            }
            WM_ERASEBKGND => {
                paint(window, HDC(wide.0 as *mut _), state);
                LRESULT(1)
            }
            WM_SIZE => {
                let result = DefSubclassProc(window, message, wide, long);
                place(window, state);
                // [cheesecake] the button moved away from the pointer
                state.pointer.set(0);
                if state.starting.get() {
                    let _ = InvalidateRect(Some(window), None, true);
                    let _ = InvalidateRect(Some(state.logo.get()), None, true);
                }
                (state.tell)(look(window, state));
                result
            }
            WM_NCDESTROY => {
                drop(Box::from_raw(pointer));
                DefSubclassProc(window, message, wide, long)
            }
            _ => DefSubclassProc(window, message, wide, long),
        }
    }
}

/// The first thing on screen, before the browser engine runs.
unsafe fn paint(window: HWND, canvas: HDC, state: &State) {
    let [red, green, blue] = state.back.get().map(u32::from);
    let mut size = RECT::default();
    // SAFETY: the caller got `canvas` from WM_ERASEBKGND of this window.
    unsafe {
        let _ = GetClientRect(window, &mut size);
        let brush = CreateSolidBrush(COLORREF(red | green << 8 | blue << 16));
        FillRect(canvas, &size, brush);
        let _ = DeleteObject(brush.into());
        if !state.starting.get() {
            return;
        }
        let logo = scaled(window, LOGO);
        let module = GetModuleHandleW(None).unwrap_or_default();
        let name = PCWSTR(std::ptr::without_provenance(1));
        let flags = LR_DEFAULTCOLOR;
        if let Ok(icon) = LoadImageW(Some(module.into()), name, IMAGE_ICON, logo, logo, flags) {
            let icon = HICON(icon.0);
            let (x, y) = ((size.right - logo) / 2, (size.bottom - logo) / 2);
            let _ = DrawIconEx(canvas, x, y, icon, logo, logo, 0, None, DI_NORMAL);
            let _ = DestroyIcon(icon);
        }
    }
}

fn child(parent: HWND, state: &State) -> HWND {
    let name = w!("Z3FramePart");
    // SAFETY: a second registration fails without harm; the parent owns and ends the child.
    unsafe {
        let module = GetModuleHandleW(None).unwrap_or_default();
        RegisterClassW(&WNDCLASSW {
            lpfnWndProc: Some(part),
            hInstance: module.into(),
            lpszClassName: name,
            ..Default::default()
        });
        let style = WS_CHILD | WS_CLIPSIBLINGS;
        let more = WINDOW_EX_STYLE::default();
        let owner = Some(module.into());
        let made = CreateWindowExW(
            more,
            name,
            None,
            style,
            0,
            0,
            0,
            0,
            Some(parent),
            None,
            owner,
            None,
        )
        .unwrap_or_default();
        SetWindowLongPtrW(made, GWLP_USERDATA, &raw const *state as isize);
        made
    }
}

// [cheesecake] never painted, so the page shows through; Windows still finds it under the pointer
unsafe extern "system" fn part(window: HWND, message: u32, wide: WPARAM, long: LPARAM) -> LRESULT {
    // SAFETY: our own window class, on the thread of its parent.
    unsafe {
        // [cheesecake] Windows ends the children before the parent frees this
        let state = GetWindowLongPtrW(window, GWLP_USERDATA) as *const State;
        let Some(state) = state.as_ref() else {
            return DefWindowProcW(window, message, wide, long);
        };
        let maximize = window == state.snap.get();
        let parent = GetParent(window).unwrap_or_default();
        let hover = |pointer: u8| {
            if state.pointer.replace(pointer) != pointer {
                (state.tell)(look(parent, state));
            }
        };
        let pressed = state.pointer.get() == 2;
        if window == state.logo.get() {
            return match message {
                WM_ERASEBKGND => {
                    paint(window, HDC(wide.0 as *mut _), state);
                    LRESULT(1)
                }
                WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
                _ => DefWindowProcW(window, message, wide, long),
            };
        }
        match (message, maximize) {
            (WM_ERASEBKGND, _) => LRESULT(1),
            (WM_NCHITTEST, true) => LRESULT(HTMAXBUTTON as isize),
            (WM_NCHITTEST, _) => {
                let mut size = RECT::default();
                let _ = GetWindowRect(window, &mut size);
                let (x, corner) = (i32::from(long.0 as i16), scaled(window, 12));
                LRESULT(if x < size.left + corner {
                    HTTOPLEFT
                } else if x >= size.right - corner {
                    HTTOPRIGHT
                } else {
                    HTTOP
                } as isize)
            }
            (WM_NCMOUSEMOVE, true) => {
                let mut track = TRACKMOUSEEVENT {
                    cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                    dwFlags: TME_LEAVE | TME_NONCLIENT,
                    hwndTrack: window,
                    dwHoverTime: 0,
                };
                let _ = TrackMouseEvent(&mut track);
                hover(if pressed { 2 } else { 1 });
                DefWindowProcW(window, message, wide, long)
            }
            (WM_NCMOUSELEAVE, true) => {
                hover(0);
                DefWindowProcW(window, message, wide, long)
            }
            (WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK, true) => {
                hover(2);
                LRESULT(0)
            }
            (WM_NCLBUTTONUP, true) => {
                if pressed {
                    hover(1);
                    act(parent.0 as isize, "maximize");
                }
                LRESULT(0)
            }
            (WM_NCRBUTTONDOWN | WM_NCRBUTTONUP, _) => LRESULT(0),
            // [cheesecake] the parent resizes, not this strip
            (WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK, _) => {
                SendMessageW(parent, message, Some(wide), Some(long))
            }
            _ => DefWindowProcW(window, message, wide, long),
        }
    }
}
