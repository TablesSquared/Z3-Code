// [cheesecake] real paths of files dropped on the page
use std::{
    collections::HashMap,
    sync::{Arc, Condvar, Mutex},
    time::Duration,
};

use webview2_com::{
    Microsoft::Web::WebView2::Win32::{
        ICoreWebView2, ICoreWebView2File, ICoreWebView2WebMessageReceivedEventArgs,
        ICoreWebView2WebMessageReceivedEventArgs2,
    },
    WebMessageReceivedEventHandler, take_pwstr,
};
use windows::core::{Interface, PWSTR, Result};

pub const ROUTE: &str = "/__zenith/path/";

#[derive(Clone, Default)]
pub struct Dropped(Arc<(Mutex<HashMap<String, String>>, Condvar)>);

impl Dropped {
    pub fn listen(&self, webview: &ICoreWebView2) -> Result<()> {
        let store = self.clone();
        let handler = WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
            if let Some((id, path)) = args.and_then(|args| read(&args).ok()).flatten() {
                store.0.0.lock().unwrap().insert(id, path);
                store.0.1.notify_all();
            }
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: called on the thread that owns the webview.
        unsafe { webview.add_WebMessageReceived(&handler, &mut token) }
    }

    /// Waits for the path sent under `id`; call it off the window's thread.
    pub fn take(&self, id: &str) -> Option<String> {
        let paths = self.0.0.lock().unwrap();
        let (mut paths, _) = self
            .0
            .1
            .wait_timeout_while(paths, Duration::from_secs(2), |p| !p.contains_key(id))
            .unwrap();
        paths.remove(id)
    }
}

fn read(args: &ICoreWebView2WebMessageReceivedEventArgs) -> Result<Option<(String, String)>> {
    // SAFETY: COM calls on the event's own arguments, on the thread that raised it.
    unsafe {
        let mut text = PWSTR::null();
        args.Source(&mut text)?;
        if !crate::is_own(&take_pwstr(text)) {
            return Ok(None);
        }
        let mut text = PWSTR::null();
        args.TryGetWebMessageAsString(&mut text)?;
        let message = take_pwstr(text);
        let Some(id) = message.strip_prefix("file:") else {
            return Ok(None);
        };
        let objects = args
            .cast::<ICoreWebView2WebMessageReceivedEventArgs2>()?
            .AdditionalObjects()?;
        let mut path = PWSTR::null();
        objects
            .GetValueAtIndex(0)?
            .cast::<ICoreWebView2File>()?
            .Path(&mut path)?;
        Ok(Some((id.to_owned(), take_pwstr(path))))
    }
}
