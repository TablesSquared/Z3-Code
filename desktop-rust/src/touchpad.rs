// [cheesecake] every finger on the touchpad, straight from the device; runs only while the page asks
use std::{collections::HashSet, ffi::c_void, mem, sync::mpsc, thread};

use serde_json::{Value, json};
use windows::{
    Foundation::TypedEventHandler,
    UI::Input::{TouchpadGesturesController, TouchpadGlobalGestureKinds},
    Win32::{
        Devices::HumanInterfaceDevice::{
            HIDP_CAPS, HIDP_STATUS_SUCCESS, HIDP_VALUE_CAPS, HidP_GetCaps, HidP_GetUsageValue,
            HidP_GetUsages, HidP_GetValueCaps, HidP_Input, PHIDP_PREPARSED_DATA,
        },
        Foundation::{HANDLE, HWND, LPARAM, POINT, RECT, WPARAM},
        Graphics::Gdi::ClientToScreen,
        System::Threading::GetCurrentThreadId,
        UI::{
            Input::{
                GetRawInputData, GetRawInputDeviceInfoW, GetRawInputDeviceList, HRAWINPUT,
                RAWINPUT, RAWINPUTDEVICE, RAWINPUTDEVICELIST, RAWINPUTHEADER, RID_DEVICE_INFO,
                RID_INPUT, RIDEV_INPUTSINK, RIDEV_REMOVE, RIDI_DEVICEINFO, RIDI_PREPARSEDDATA,
                RIM_TYPEHID, RegisterRawInputDevices,
            },
            Shell::ShellExecuteW,
            WindowsAndMessaging::{
                ClipCursor, CreateWindowExW, DestroyWindow, DispatchMessageW, GetCursorPos,
                GetForegroundWindow, GetMessageW, HWND_MESSAGE, MSG, PostThreadMessageW,
                SW_SHOWNORMAL, SetCursorPos, WINDOW_EX_STYLE, WINDOW_STYLE, WM_INPUT, WM_QUIT,
            },
        },
    },
    core::{Error, w},
};

const DESKTOP: u16 = 0x01;
const DIGITIZER: u16 = 0x0D;
const TOUCHPAD: u16 = 0x05;
const X: u16 = 0x30;
const Y: u16 = 0x31;
const TIP: u16 = 0x42;
const CONFIDENCE: u16 = 0x47;
const CONTACT_ID: u16 = 0x51;
const CONTACT_COUNT: u16 = 0x54;

#[derive(Clone, Copy, Debug, PartialEq)]
struct Contact {
    id: u32,
    /// Share of the pad, 0 to 1, from its top left corner.
    x: f64,
    y: f64,
    down: bool,
    /// False when the pad takes it for a palm.
    finger: bool,
}

/// Puts the reports of one moment together; a pad may split its fingers over several.
#[derive(Default)]
struct Frames {
    missing: usize,
    contacts: Vec<Contact>,
    known: HashSet<u32>,
}

impl Frames {
    /// The fingers that are down, once everything of this moment has arrived.
    fn add(&mut self, count: usize, contacts: &[Contact]) -> Option<Vec<Contact>> {
        // [cheesecake] only the first report of a moment has the count, the rest say 0
        if count > 0 {
            self.missing = count;
            self.contacts.clear();
        }
        if self.missing == 0 {
            return None;
        }
        let taken = contacts.len().min(self.missing);
        self.contacts.extend(&contacts[..taken]);
        self.missing -= taken;
        if self.missing > 0 {
            return None;
        }
        let mut down = mem::take(&mut self.contacts);
        // [cheesecake] a finger that lands flat later on stays a finger
        down.retain(|c| c.down && (c.finger || self.known.contains(&c.id)));
        self.known = down.iter().map(|c| c.id).collect();
        Some(down)
    }
}

struct Slot {
    link: u16,
    x: (f64, f64),
    y: (f64, f64),
}

struct Pad {
    device: isize,
    // [cheesecake] u64 keeps the buffer aligned for Windows' parser
    parsed: Vec<u64>,
    slots: Vec<Slot>,
    report: usize,
    millimetres: (f64, f64),
}

fn millimetres(cap: &HIDP_VALUE_CAPS) -> f64 {
    let size = f64::from(cap.PhysicalMax - cap.PhysicalMin);
    // [cheesecake] the exponent is a signed half byte
    let power = match cap.UnitsExp & 0xF {
        high @ 8.. => high as i32 - 16,
        low => low as i32,
    };
    let unit = match cap.Units & 0xF {
        1 => 10.0,
        3 => 25.4,
        _ => return 0.0,
    };
    size * unit * 10f64.powi(power)
}

impl Pad {
    fn data(&self) -> PHIDP_PREPARSED_DATA {
        PHIDP_PREPARSED_DATA(self.parsed.as_ptr() as isize)
    }

    fn open(device: HANDLE) -> Option<Self> {
        let mut size = 0;
        // SAFETY: the first call asks for the size, the second fills a buffer of that size.
        let parsed = unsafe {
            GetRawInputDeviceInfoW(Some(device), RIDI_PREPARSEDDATA, None, &mut size);
            let mut parsed = vec![0u64; (size as usize).div_ceil(8)];
            let got = GetRawInputDeviceInfoW(
                Some(device),
                RIDI_PREPARSEDDATA,
                Some(parsed.as_mut_ptr().cast()),
                &mut size,
            );
            if got == 0 || got == u32::MAX {
                return None;
            }
            parsed
        };
        let mut pad = Self {
            device: device.0 as isize,
            parsed,
            slots: Vec::new(),
            report: 0,
            millimetres: (0.0, 0.0),
        };
        let mut caps = HIDP_CAPS::default();
        // SAFETY: `parsed` came from Windows and the lengths match the buffers.
        let values = unsafe {
            if HidP_GetCaps(pad.data(), &mut caps) != HIDP_STATUS_SUCCESS {
                return None;
            }
            let mut count = caps.NumberInputValueCaps;
            let mut values = vec![HIDP_VALUE_CAPS::default(); count.into()];
            if HidP_GetValueCaps(HidP_Input, values.as_mut_ptr(), &mut count, pad.data())
                != HIDP_STATUS_SUCCESS
            {
                return None;
            }
            values.truncate(count.into());
            values
        };
        pad.report = caps.InputReportByteLength.into();
        // SAFETY: both forms of the union start with the usage.
        let usage = |cap: &HIDP_VALUE_CAPS| unsafe { cap.Anonymous.NotRange.Usage };
        let find = |link: u16, page: u16, wanted: u16| {
            values.iter().find(|cap| {
                cap.LinkCollection == link && cap.UsagePage == page && usage(cap) == wanted
            })
        };
        let span = |cap: &HIDP_VALUE_CAPS| (f64::from(cap.LogicalMin), f64::from(cap.LogicalMax));
        for id in &values {
            if id.UsagePage != DIGITIZER || usage(id) != CONTACT_ID {
                continue;
            }
            let link = id.LinkCollection;
            let (Some(x), Some(y)) = (find(link, DESKTOP, X), find(link, DESKTOP, Y)) else {
                continue;
            };
            pad.millimetres = (millimetres(x), millimetres(y));
            pad.slots.push(Slot {
                link,
                x: span(x),
                y: span(y),
            });
        }
        (!pad.slots.is_empty()).then_some(pad)
    }

    fn value(&self, page: u16, link: u16, usage: u16, report: &[u8]) -> Option<u32> {
        let mut value = 0;
        // SAFETY: `parsed` belongs to the device that sent `report`.
        let status = unsafe {
            HidP_GetUsageValue(
                HidP_Input,
                page,
                Some(link),
                usage,
                &mut value,
                self.data(),
                report,
            )
        };
        (status == HIDP_STATUS_SUCCESS).then_some(value)
    }

    fn read(&self, report: &mut [u8]) -> Option<(usize, Vec<Contact>)> {
        let count = self.value(DIGITIZER, 0, CONTACT_COUNT, report)?;
        let share = |value: u32, (from, to): (f64, f64)| {
            ((f64::from(value) - from) / (to - from).max(1.0)).clamp(0.0, 1.0)
        };
        let mut contacts = Vec::with_capacity(self.slots.len());
        for slot in &self.slots {
            let mut usages = [0u16; 16];
            let mut length = usages.len() as u32;
            // SAFETY: `length` is the room in `usages`.
            let status = unsafe {
                HidP_GetUsages(
                    HidP_Input,
                    DIGITIZER,
                    Some(slot.link),
                    usages.as_mut_ptr(),
                    &mut length,
                    self.data(),
                    report,
                )
            };
            if status != HIDP_STATUS_SUCCESS {
                length = 0;
            }
            let on = &usages[..length as usize];
            contacts.push(Contact {
                id: self.value(DIGITIZER, slot.link, CONTACT_ID, report)?,
                x: share(self.value(DESKTOP, slot.link, X, report)?, slot.x),
                y: share(self.value(DESKTOP, slot.link, Y, report)?, slot.y),
                down: on.contains(&TIP),
                finger: on.contains(&CONFIDENCE),
            });
        }
        Some((count as usize, contacts))
    }
}

fn pads() -> Vec<Pad> {
    let size = size_of::<RAWINPUTDEVICELIST>() as u32;
    let mut count = 0;
    // SAFETY: the first call asks for the count, the second fills a list of that length.
    let list = unsafe {
        GetRawInputDeviceList(None, &mut count, size);
        let mut list = vec![RAWINPUTDEVICELIST::default(); count as usize];
        let got = GetRawInputDeviceList(Some(list.as_mut_ptr()), &mut count, size);
        list.truncate(if got == u32::MAX { 0 } else { got as usize });
        list
    };
    list.iter()
        .filter(|entry| entry.dwType == RIM_TYPEHID)
        .filter(|entry| {
            let mut info = RID_DEVICE_INFO::default();
            let mut size = size_of::<RID_DEVICE_INFO>() as u32;
            info.cbSize = size;
            // SAFETY: `info` has the size Windows is told; `hid` is valid for a HID device.
            unsafe {
                GetRawInputDeviceInfoW(
                    Some(entry.hDevice),
                    RIDI_DEVICEINFO,
                    Some((&raw mut info).cast()),
                    &mut size,
                ) != u32::MAX
                    && info.Anonymous.hid.usUsagePage == DIGITIZER
                    && info.Anonymous.hid.usUsage == TOUCHPAD
            }
        })
        .filter_map(|entry| Pad::open(entry.hDevice))
        .collect()
}

/// Fingers at once and size in mm, or null without a precision touchpad.
pub fn info() -> Value {
    pads().first().map_or(Value::Null, |pad| {
        let (width, height) = pad.millimetres;
        json!({ "contacts": pad.slots.len(), "width": width, "height": height, "quiet": Quiet::possible() })
    })
}

pub fn open_settings() {
    // SAFETY: constant, null-terminated strings.
    unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            w!("ms-settings:devices-touchpad"),
            None,
            None,
            SW_SHOWNORMAL,
        )
    };
}

fn register(window: Option<HWND>) -> windows::core::Result<()> {
    let device = RAWINPUTDEVICE {
        usUsagePage: DIGITIZER,
        usUsage: TOUCHPAD,
        // [cheesecake] the focus is in WebView2's own process, so ask for all input and check below
        dwFlags: if window.is_some() {
            RIDEV_INPUTSINK
        } else {
            RIDEV_REMOVE
        },
        hwndTarget: window.unwrap_or_default(),
    };
    // SAFETY: one valid entry of the stated size.
    unsafe { RegisterRawInputDevices(&[device], size_of::<RAWINPUTDEVICE>() as u32) }
}

/// The device and its reports in one message.
fn reports(input: LPARAM) -> Option<(isize, usize, Vec<u8>)> {
    let header = size_of::<RAWINPUTHEADER>() as u32;
    let handle = HRAWINPUT(input.0 as *mut c_void);
    let mut size = 0;
    // SAFETY: the first call asks for the size, the second fills an aligned buffer of that size.
    // The lengths Windows wrote are checked against the buffer.
    unsafe {
        GetRawInputData(handle, RID_INPUT, None, &mut size, header);
        let room = (size as usize).max(size_of::<RAWINPUT>());
        let mut buffer = vec![0u64; room.div_ceil(8)];
        let start = buffer.as_mut_ptr();
        let got = GetRawInputData(handle, RID_INPUT, Some(start.cast()), &mut size, header);
        let raw = &*start.cast::<RAWINPUT>();
        if got == u32::MAX || got == 0 || raw.header.dwType != RIM_TYPEHID.0 {
            return None;
        }
        let hid = &raw.data.hid;
        let (each, count) = (hid.dwSizeHid as usize, hid.dwCount as usize);
        let first = hid.bRawData.as_ptr();
        let offset = first as usize - start as usize;
        let length = each.checked_mul(count)?;
        if each == 0 || offset + length > got as usize {
            return None;
        }
        let bytes = std::slice::from_raw_parts(first, length).to_vec();
        Some((raw.header.hDevice.0 as isize, each, bytes))
    }
}

/// Keeps the pointer on one spot, so that playing does not click elsewhere.
struct Held {
    before: POINT,
}

impl Held {
    fn at(window: isize, x: f64, y: f64) -> Self {
        let mut before = POINT::default();
        let mut spot = POINT {
            x: x as i32,
            y: y as i32,
        };
        // SAFETY: plain calls with valid pointers.
        unsafe {
            let _ = GetCursorPos(&mut before);
            let _ = ClientToScreen(HWND(window as *mut _), &mut spot);
            let _ = SetCursorPos(spot.x, spot.y);
            let _ = ClipCursor(Some(&RECT {
                left: spot.x,
                top: spot.y,
                right: spot.x + 1,
                bottom: spot.y + 1,
            }));
        }
        Self { before }
    }
}

impl Drop for Held {
    fn drop(&mut self) {
        // SAFETY: plain calls.
        unsafe {
            let _ = ClipCursor(None);
            let _ = SetCursorPos(self.before.x, self.before.y);
        }
    }
}

/// Takes Windows' three, four and five finger gestures while it lives. Windows gives them back by
/// itself when the app ends, so a crash leaves nothing changed.
struct Quiet(TouchpadGesturesController);

impl Quiet {
    /// Whether Windows really hands them over, not only whether it knows how to.
    fn possible() -> bool {
        Self::start().is_some()
    }

    /// Nothing to report without it: songs still play, with the gestures as they are.
    fn start() -> Option<Self> {
        TouchpadGesturesController::IsSupported()
            .and_then(|known| {
                if known {
                    Self::take()
                } else {
                    Err(Error::empty())
                }
            })
            .inspect_err(|error| eprintln!("touchpad gestures stay with Windows: {error}"))
            .ok()
    }

    fn take() -> windows::core::Result<Self> {
        // [cheesecake] slides (1, 2, 4) and taps (8, 16, 32) with 3, 4 and 5 fingers
        let all = TouchpadGlobalGestureKinds(0b11_1111);
        let quiet = Self(TouchpadGesturesController::CreateForProcess()?);
        let controller = &quiet.0;
        controller.SetEnabled(true)?;
        controller.SetSupportedGestures(all)?;
        // [cheesecake] Windows keeps a gesture that nobody listens to
        controller.GlobalActionPerformed(&TypedEventHandler::new(|_, _| Ok(())))?;
        controller.PointerPressed(&TypedEventHandler::new(|_, _| Ok(())))?;
        controller.PointerMoved(&TypedEventHandler::new(|_, _| Ok(())))?;
        controller.PointerReleased(&TypedEventHandler::new(|_, _| Ok(())))?;
        if !controller.Enabled()? || controller.SupportedGestures()? != all {
            return Err(Error::empty());
        }
        Ok(quiet)
    }
}

impl Drop for Quiet {
    fn drop(&mut self) {
        let _ = self.0.SetEnabled(false);
    }
}

/// Reads the touchpad until it is dropped.
pub struct Reader {
    thread: u32,
    worker: Option<thread::JoinHandle<()>>,
    _held: Option<Held>,
    _quiet: Option<Quiet>,
}

impl Reader {
    /// `send` gets `[[id, x, y], ...]` for the fingers that are down, each time they change.
    /// Nothing is read while another window than `window` is in front.
    pub fn start(
        window: isize,
        pointer: Option<(f64, f64)>,
        quiet: bool,
        send: impl Fn(Value) + Send + 'static,
    ) -> Result<Self, String> {
        let (ready, started) = mpsc::channel();
        let worker = thread::spawn(move || listen(window, &ready, &send));
        let thread = started
            .recv()
            .map_err(|_| "The touchpad reader stopped.".to_owned())
            .flatten()?;
        Ok(Self {
            thread,
            worker: Some(worker),
            _held: pointer.map(|(x, y)| Held::at(window, x, y)),
            _quiet: quiet.then(Quiet::start).flatten(),
        })
    }
}

impl Drop for Reader {
    fn drop(&mut self) {
        // SAFETY: the thread has a message queue, or it is already gone.
        let _ = unsafe { PostThreadMessageW(self.thread, WM_QUIT, WPARAM(0), LPARAM(0)) };
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

fn listen(window: isize, ready: &mpsc::Sender<Result<u32, String>>, send: &impl Fn(Value)) {
    let pads = pads();
    if pads.is_empty() {
        let _ = ready.send(Err("No precision touchpad was found.".into()));
        return;
    }
    // SAFETY: "STATIC" is a system class; the window belongs to this thread.
    let inbox = unsafe {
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
        )
    };
    let inbox = match inbox.and_then(|inbox| register(Some(inbox)).map(|()| inbox)) {
        Ok(inbox) => inbox,
        Err(error) => {
            let _ = ready.send(Err(error.to_string()));
            return;
        }
    };
    // SAFETY: plain call.
    let _ = ready.send(Ok(unsafe { GetCurrentThreadId() }));

    let mut frames = Frames::default();
    let mut last: Vec<Contact> = Vec::new();
    let mut message = MSG::default();
    // SAFETY: `message` is valid for each call, on the thread that owns the window.
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
        if message.message == WM_INPUT
            && let Some((device, size, mut bytes)) = reports(message.lParam)
            && let Some(pad) = pads.iter().find(|p| p.device == device && p.report == size)
        {
            // SAFETY: plain call.
            let front = unsafe { GetForegroundWindow() }.0 as isize == window;
            for report in bytes.chunks_exact_mut(size) {
                let Some((count, contacts)) = pad.read(report) else {
                    continue;
                };
                let Some(mut down) = frames.add(count, &contacts) else {
                    continue;
                };
                if !front {
                    down.clear();
                }
                if down != last {
                    send(down.iter().map(|c| json!([c.id, c.x, c.y])).collect());
                    last = down;
                }
            }
        }
        // SAFETY: Windows frees the input in the default handler.
        unsafe { DispatchMessageW(&message) };
    }
    let _ = register(None);
    // SAFETY: made above, on this thread.
    let _ = unsafe { DestroyWindow(inbox) };
}

#[cfg(test)]
mod tests {
    use super::*;

    fn finger(id: u32) -> Contact {
        Contact {
            id,
            x: 0.5,
            y: 0.5,
            down: true,
            finger: true,
        }
    }
    fn ids(frame: Option<Vec<Contact>>) -> Option<Vec<u32>> {
        frame.map(|all| all.iter().map(|c| c.id).collect())
    }

    #[test]
    fn unused_places_in_a_report_are_skipped() {
        let mut frames = Frames::default();
        let report = [finger(1), finger(2), finger(0)];
        assert_eq!(ids(frames.add(2, &report)), Some(vec![1, 2]));
        assert_eq!(ids(frames.add(0, &report)), None);
    }

    #[test]
    fn a_moment_can_span_reports() {
        let mut frames = Frames::default();
        assert_eq!(ids(frames.add(3, &[finger(1), finger(2)])), None);
        assert_eq!(
            ids(frames.add(0, &[finger(3), finger(9)])),
            Some(vec![1, 2, 3])
        );
    }

    #[test]
    fn palms_and_lifted_fingers_do_not_count() {
        let mut frames = Frames::default();
        let flat = Contact {
            finger: false,
            ..finger(4)
        };
        assert_eq!(ids(frames.add(1, &[flat])), Some(vec![]));
        assert_eq!(ids(frames.add(1, &[finger(4)])), Some(vec![4]));
        assert_eq!(ids(frames.add(1, &[flat])), Some(vec![4]));
        let up = Contact {
            down: false,
            ..finger(4)
        };
        assert_eq!(ids(frames.add(1, &[up])), Some(vec![]));
        assert_eq!(ids(frames.add(1, &[flat])), Some(vec![]));
    }

    #[test]
    fn it_starts_and_stops_again() {
        if pads().is_empty() {
            return;
        }
        for _ in 0..3 {
            drop(Reader::start(0, None, true, |_| {}).unwrap());
        }
    }

    #[test]
    fn windows_hands_the_gestures_over() {
        if TouchpadGesturesController::IsSupported().unwrap_or(false) {
            assert!(Quiet::possible());
        }
    }

    /// Needs a hand: `cargo test hand -- --ignored --nocapture`, then play on the touchpad.
    #[test]
    #[ignore = "counts real touches for 20 s"]
    fn hand() {
        println!("{}", info());
        // SAFETY: plain call.
        let front = unsafe { GetForegroundWindow() }.0 as isize;
        let (tell, told) = mpsc::channel();
        let reader = Reader::start(front, None, false, move |v| drop(tell.send(v))).unwrap();
        thread::sleep(std::time::Duration::from_secs(20));
        drop(reader);
        let all: Vec<Value> = told.iter().collect();
        let most = all.iter().filter_map(|v| v.as_array().map(Vec::len)).max();
        println!("{} changes, {most:?} fingers at most", all.len());
    }
}
