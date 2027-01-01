// [cheesecake] a mod's frame may not move itself to a site: that is how it could carry chat text away
use webview2_com::{
    FrameCreatedEventHandler, FrameNavigationStartingEventHandler,
    Microsoft::Web::WebView2::Win32::{ICoreWebView2, ICoreWebView2_4, ICoreWebView2Frame2},
    take_pwstr,
};
use windows::core::{Interface, PWSTR, Result};

/** The name the app gives every mod frame. */
pub const MOD_FRAME: &str = "z3-mod";

/** Only its own page may load in a mod frame. */
pub fn allowed(uri: &str) -> bool {
    uri == "about:srcdoc" || uri == "about:blank"
}

pub fn guard(webview: &ICoreWebView2) -> Result<()> {
    let webview = webview.cast::<ICoreWebView2_4>()?;
    let created = FrameCreatedEventHandler::create(Box::new(|_, args| {
        let Some(args) = args else { return Ok(()) };
        // SAFETY: COM calls on the event's own arguments, on the thread that raised it.
        unsafe {
            let frame = args.Frame()?;
            let mut name = PWSTR::null();
            frame.Name(&mut name)?;
            if take_pwstr(name) != MOD_FRAME {
                return Ok(());
            }
            let frame = frame.cast::<ICoreWebView2Frame2>()?;
            let starting = FrameNavigationStartingEventHandler::create(Box::new(|_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut uri = PWSTR::null();
                args.Uri(&mut uri)?;
                if !allowed(&take_pwstr(uri)) {
                    args.SetCancel(true)?;
                }
                Ok(())
            }));
            let mut token = 0;
            frame.add_NavigationStarting(&starting, &mut token)?;
        }
        Ok(())
    }));
    let mut token = 0;
    // SAFETY: called on the thread that owns the webview.
    unsafe { webview.add_FrameCreated(&created, &mut token) }
}

#[cfg(test)]
mod tests {
    use super::allowed;

    #[test]
    fn only_its_own_page() {
        assert!(allowed("about:srcdoc"));
        assert!(!allowed("https://example.com/?chat=hello"));
        assert!(!allowed("zenith://localhost/"));
    }
}
