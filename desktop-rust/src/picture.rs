// [cheesecake] pictures of windows and program icons, as PNG bytes
use std::{ffi::c_void, path::Path};

use windows::{
    Win32::{
        Foundation::{CloseHandle, HWND, RECT},
        Graphics::{
            Dwm::{DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute},
            Gdi::{
                BITMAPINFO, BITMAPINFOHEADER, BitBlt, CreateCompatibleDC, CreateDIBSection,
                DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC, HBITMAP, HDC,
                MONITOR_DEFAULTTONEAREST, MonitorFromWindow, ReleaseDC, SRCCOPY, SelectObject,
            },
        },
        Storage::{
            FileSystem::{
                FILE_FLAGS_AND_ATTRIBUTES, GetFileVersionInfoSizeW, GetFileVersionInfoW,
                VerQueryValueW,
            },
            Xps::{PRINT_WINDOW_FLAGS, PrintWindow},
        },
        System::Threading::{
            OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
            QueryFullProcessImageNameW,
        },
        UI::{
            HiDpi::{GetDpiForMonitor, GetDpiForWindow, MDT_EFFECTIVE_DPI},
            Shell::{SHFILEINFOW, SHGFI_ICON, SHGetFileInfoW},
            WindowsAndMessaging::{
                DI_NORMAL, DestroyIcon, DrawIconEx, GetWindowRect, GetWindowTextW,
                GetWindowThreadProcessId, IsIconic,
            },
        },
    },
    core::{HSTRING, PWSTR, w},
};

const RENDER_FULL_CONTENT: PRINT_WINDOW_FLAGS = PRINT_WINDOW_FLAGS(2);
const ICON_SIZE: i32 = 32;

/// A 32-bit bitmap that Windows can draw on, top row first.
struct Canvas {
    dc: HDC,
    bitmap: HBITMAP,
    bits: *mut c_void,
    width: i32,
    height: i32,
}

impl Canvas {
    fn new(width: i32, height: i32) -> Result<Self, String> {
        if width <= 0 || height <= 0 {
            return Err("The window has no size.".into());
        }
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits = std::ptr::null_mut();
        // SAFETY: `info` describes the bitmap; both objects are freed in `drop`.
        unsafe {
            let dc = CreateCompatibleDC(None);
            let bitmap = match CreateDIBSection(Some(dc), &info, DIB_RGB_COLORS, &mut bits, None, 0)
            {
                Ok(bitmap) => bitmap,
                Err(error) => {
                    let _ = DeleteDC(dc);
                    return Err(error.to_string());
                }
            };
            SelectObject(dc, bitmap.into());
            Ok(Self {
                dc,
                bitmap,
                bits,
                width,
                height,
            })
        }
    }

    fn pixels(&self) -> &[[u8; 4]] {
        // SAFETY: the bitmap owns width × height four-byte pixels until `drop`.
        unsafe {
            std::slice::from_raw_parts(self.bits.cast(), self.width as usize * self.height as usize)
        }
    }
}

impl Drop for Canvas {
    fn drop(&mut self) {
        // SAFETY: made in `new`, freed once; the DC goes first so the bitmap is free.
        unsafe {
            let _ = DeleteDC(self.dc);
            let _ = DeleteObject(self.bitmap.into());
        }
    }
}

fn encode(rgba: &[u8], width: u32, height: u32) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    let mut encoder = png::Encoder::new(&mut bytes, width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.set_compression(png::Compression::Fast);
    encoder
        .write_header()
        .and_then(|mut writer| writer.write_image_data(rgba))
        .map_err(|e| e.to_string())?;
    Ok(bytes)
}

pub fn window(window: HWND) -> Result<Vec<u8>, String> {
    let mut outer = RECT::default();
    let mut frame = RECT::default();
    // SAFETY: both rectangles are valid for writing.
    unsafe {
        if window.is_invalid() || IsIconic(window).as_bool() {
            return Err("There is no open window to capture.".into());
        }
        GetWindowRect(window, &mut outer).map_err(|e| e.to_string())?;
        // [cheesecake] the outer rectangle includes invisible resize borders
        if DwmGetWindowAttribute(
            window,
            DWMWA_EXTENDED_FRAME_BOUNDS,
            (&raw mut frame).cast(),
            size_of::<RECT>() as u32,
        )
        .is_err()
        {
            frame = outer;
        }
    }
    let canvas = Canvas::new(outer.right - outer.left, outer.bottom - outer.top)?;
    // SAFETY: the canvas is as large as the window.
    let drawn = !is_stretched(window)
        && unsafe { PrintWindow(window, canvas.dc, RENDER_FULL_CONTENT) }.as_bool();
    let blank = |canvas: &Canvas| {
        let pixels = canvas.pixels();
        pixels.iter().all(|p| p[..3] == pixels[0][..3])
    };
    if !drawn || blank(&canvas) {
        // [cheesecake] some games draw nothing on request; copy what is on screen instead
        // SAFETY: the screen DC is released right after the copy.
        unsafe {
            let screen = GetDC(None);
            let copied = BitBlt(
                canvas.dc,
                0,
                0,
                canvas.width,
                canvas.height,
                Some(screen),
                outer.left,
                outer.top,
                SRCCOPY,
            );
            ReleaseDC(None, screen);
            copied.map_err(|e| e.to_string())?;
        }
    }
    let left = (frame.left - outer.left).clamp(0, canvas.width - 1) as usize;
    let top = (frame.top - outer.top).clamp(0, canvas.height - 1) as usize;
    let right = (frame.right - outer.left).clamp(left as i32 + 1, canvas.width) as usize;
    let bottom = (frame.bottom - outer.top).clamp(top as i32 + 1, canvas.height) as usize;
    let rgba: Vec<u8> = canvas
        .pixels()
        .chunks_exact(canvas.width as usize)
        .take(bottom)
        .skip(top)
        .flat_map(|row| &row[left..right])
        .flat_map(|p| [p[2], p[1], p[0], 255])
        .collect();
    encode(&rgba, (right - left) as u32, (bottom - top) as u32)
}

/// Windows enlarges programs that ignore the screen's scale, but prints them at their own size.
fn is_stretched(window: HWND) -> bool {
    let (mut x, mut y) = (0, 0);
    // SAFETY: both numbers are valid for writing.
    unsafe {
        let screen = MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST);
        GetDpiForMonitor(screen, MDT_EFFECTIVE_DPI, &mut x, &mut y).is_ok()
            && GetDpiForWindow(window) != x
    }
}

pub fn title(window: HWND) -> String {
    let mut text = [0; 1024];
    // SAFETY: the buffer's length is passed with it.
    let length = unsafe { GetWindowTextW(window, &mut text) };
    String::from_utf16_lossy(&text[..length.max(0) as usize])
}

/// The program that owns the window.
pub fn program(window: HWND) -> Option<String> {
    let mut id = 0;
    let mut path = [0; 1024];
    let mut length = path.len() as u32;
    // SAFETY: the buffer's length is passed with it; the handle is closed.
    unsafe {
        GetWindowThreadProcessId(window, Some(&mut id));
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id).ok()?;
        let named = QueryFullProcessImageNameW(
            process,
            PROCESS_NAME_WIN32,
            PWSTR(path.as_mut_ptr()),
            &mut length,
        );
        let _ = CloseHandle(process);
        named.ok()?;
    }
    Some(String::from_utf16_lossy(&path[..length as usize]))
}

/// The name a program gives itself ("Google Chrome"), or its file name.
pub fn program_name(path: &str) -> String {
    description(path).unwrap_or_else(|| {
        Path::new(path)
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    })
}

fn description(path: &str) -> Option<String> {
    let path = HSTRING::from(path);
    // SAFETY: Windows returns pointers into `data`, read before it is dropped.
    unsafe {
        let size = GetFileVersionInfoSizeW(&path, None);
        let mut data = vec![0u8; size as usize];
        GetFileVersionInfoW(&path, None, size, data.as_mut_ptr().cast()).ok()?;
        let mut found = std::ptr::null_mut();
        let mut length = 0;
        let table = w!("\\VarFileInfo\\Translation");
        if !VerQueryValueW(data.as_ptr().cast(), table, &mut found, &mut length).as_bool()
            || length < 4
        {
            return None;
        }
        let [language, page] = found.cast::<[u16; 2]>().read_unaligned();
        let name = format!("\\StringFileInfo\\{language:04x}{page:04x}\\FileDescription");
        let name = HSTRING::from(name);
        if !VerQueryValueW(data.as_ptr().cast(), &name, &mut found, &mut length).as_bool() {
            return None;
        }
        let text = std::slice::from_raw_parts(found.cast::<u16>(), length as usize);
        let text = String::from_utf16_lossy(text);
        let text = text.trim_end_matches('\0').trim();
        (!text.is_empty()).then(|| text.to_owned())
    }
}

pub fn icon(path: &str) -> Option<Vec<u8>> {
    let mut info = SHFILEINFOW::default();
    let canvas = Canvas::new(ICON_SIZE, ICON_SIZE).ok()?;
    // SAFETY: the size matches `info`; the icon is freed after drawing.
    unsafe {
        let found = SHGetFileInfoW(
            &HSTRING::from(path),
            FILE_FLAGS_AND_ATTRIBUTES(0),
            Some(&mut info),
            size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON,
        );
        if found == 0 {
            return None;
        }
        let drawn = DrawIconEx(
            canvas.dc, 0, 0, info.hIcon, ICON_SIZE, ICON_SIZE, 0, None, DI_NORMAL,
        );
        let _ = DestroyIcon(info.hIcon);
        drawn.ok()?;
    }
    let rgba: Vec<u8> = canvas
        .pixels()
        .iter()
        .flat_map(|p| [p[2], p[1], p[0], p[3]])
        .collect();
    encode(&rgba, ICON_SIZE as u32, ICON_SIZE as u32).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn programs_have_a_name_and_an_icon() {
        let path = r"C:\Windows\explorer.exe";
        assert_eq!(program_name(path), "Windows Explorer");
        let (rgba, width, height) = crate::calls::decode_png(&icon(path).unwrap()).unwrap();
        assert_eq!((width, height), (32, 32));
        assert!(rgba.chunks(4).any(|p| p[3] == 255));
        assert_eq!(program_name(r"C:\nowhere\thing.exe"), "thing");
    }
}
