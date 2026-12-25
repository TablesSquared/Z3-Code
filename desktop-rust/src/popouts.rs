// [cheesecake] threads in their own windows: empty pages that the main page draws into
use std::{cell::RefCell, path::PathBuf, rc::Rc, thread};

use tao::{
    dpi::LogicalSize,
    event::WindowEvent,
    event_loop::{EventLoopProxy, EventLoopWindowTarget},
    platform::windows::{WindowBuilderExtWindows, WindowExtWindows},
    window::{Theme, Window, WindowBuilder, WindowId},
};
use webview2_com::{
    Microsoft::Web::WebView2::Win32::ICoreWebView2, WindowCloseRequestedEventHandler,
};
use wry::{
    NewWindowFeatures, NewWindowResponse, WebView, WebViewBuilder, WebViewBuilderExtWindows,
    WebViewExtWindows,
};

use crate::{Message, assets, calls, system};

const SIZE: LogicalSize<f64> = LogicalSize::new(1080.0, 800.0);

struct Popout {
    name: String,
    webview: WebView,
    window: Rc<Window>,
}

#[derive(Clone)]
pub struct Popouts {
    target: EventLoopWindowTarget<Message>,
    proxy: EventLoopProxy<Message>,
    dist: PathBuf,
    open: Rc<RefCell<Vec<Popout>>>,
    /// The page asked for this window, and may open it once.
    allowed: Rc<RefCell<Option<String>>>,
    look: Rc<RefCell<(f64, Option<Theme>)>>,
}

impl Popouts {
    pub fn new(
        target: EventLoopWindowTarget<Message>,
        proxy: EventLoopProxy<Message>,
        dist: PathBuf,
        zoom: f64,
    ) -> Self {
        Self {
            target,
            proxy,
            dist,
            open: Rc::default(),
            allowed: Rc::default(),
            look: Rc::new(RefCell::new((zoom, None))),
        }
    }

    pub fn allow(&self, name: &str) {
        *self.allowed.borrow_mut() = Some(name.to_owned());
    }

    /// Answers a page that wants a new window.
    pub fn request(&self, url: &str, features: NewWindowFeatures) -> NewWindowResponse {
        if url == "about:blank"
            && let Some(name) = self.allowed.borrow_mut().take()
        {
            return match self.create(name, features) {
                Ok(webview) => NewWindowResponse::Create { webview },
                Err(_) => NewWindowResponse::Deny,
            };
        }
        calls::open_web(url);
        NewWindowResponse::Deny
    }

    fn create(&self, name: String, features: NewWindowFeatures) -> Result<ICoreWebView2, String> {
        let (zoom, theme) = *self.look.borrow();
        let window = WindowBuilder::new()
            .with_title("Z3 Code")
            .with_window_icon(crate::icon())
            .with_inner_size(features.size.map_or(SIZE, |s| (s.width, s.height).into()))
            .with_min_inner_size(LogicalSize::new(400.0, 300.0))
            .with_theme(theme)
            .with_drag_and_drop(false)
            .build(&self.target)
            .map_err(|e| e.to_string())?;
        system::ignore_lone_alt(window.hwnd());
        let window = Rc::new(window);
        let titled = window.clone();
        let dist = self.dist.clone();
        let webview = WebViewBuilder::new()
            .with_environment(features.opener.environment)
            .with_asynchronous_custom_protocol("zenith".into(), move |_, request, responder| {
                let dist = dist.clone();
                thread::spawn(move || responder.respond(assets::serve(&dist, &request)));
            })
            .with_document_title_changed_handler(move |title| titled.set_title(&title))
            .with_navigation_handler(|url| {
                let own = url == "about:blank";
                if !own {
                    calls::open_external(&url);
                }
                own
            })
            .with_new_window_req_handler(|url, _| {
                calls::open_web(&url);
                NewWindowResponse::Deny
            })
            .with_permission_handler(crate::permit)
            .with_devtools(true)
            .with_browser_accelerator_keys(false)
            .with_background_color((10, 10, 10, 255))
            .build(&*window)
            .map_err(|e| e.to_string())?;
        webview.zoom(zoom).map_err(|e| e.to_string())?;
        let page = webview.webview();
        let (proxy, id) = (self.proxy.clone(), window.id());
        let closed = WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
            let _ = proxy.send_event(Message::Closed(id));
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: called on the thread that owns the webview.
        unsafe { page.add_WindowCloseRequested(&closed, &mut token) }.map_err(|e| e.to_string())?;
        self.open.borrow_mut().push(Popout {
            name,
            webview,
            window,
        });
        Ok(page)
    }

    pub fn reveal(&self, name: &str) {
        if let Some(popout) = self.open.borrow().iter().find(|p| p.name == name) {
            crate::reveal(&popout.window);
        }
    }

    pub fn event(&self, id: WindowId, event: &WindowEvent) {
        let open = self.open.borrow();
        let Some(popout) = open.iter().find(|p| p.window.id() == id) else {
            return;
        };
        match event {
            // [cheesecake] the page closes itself, so the thread goes back to the main window
            WindowEvent::CloseRequested => drop(popout.webview.evaluate_script("window.close()")),
            WindowEvent::Focused(true) => drop(popout.webview.focus()),
            _ => {}
        }
    }

    pub fn close(&self, id: WindowId) {
        let closed: Vec<Popout> = self
            .open
            .borrow_mut()
            .extract_if(.., |p| p.window.id() == id)
            .collect();
        drop(closed);
    }

    pub fn close_all(&self) {
        let closed = std::mem::take(&mut *self.open.borrow_mut());
        drop(closed);
    }

    pub fn set_zoom(&self, zoom: f64) {
        self.look.borrow_mut().0 = zoom;
        for popout in self.open.borrow().iter() {
            let _ = popout.webview.zoom(zoom);
        }
    }

    pub fn set_theme(&self, theme: Option<Theme>) {
        self.look.borrow_mut().1 = theme;
        for popout in self.open.borrow().iter() {
            popout.window.set_theme(theme);
        }
    }
}
