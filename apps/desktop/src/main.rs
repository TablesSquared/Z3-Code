#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// [cheesecake] Z3 Code desktop shell: Rust in place of Electron, same web UI

mod assets;
mod calls;
mod capture;
mod dropped;
mod frame;
mod helper;
mod keys;
mod menu;
mod modframes;
mod picture;
mod popouts;
mod server;
mod share;
mod store;
mod system;
mod touchpad;

use std::{
    path::PathBuf,
    sync::Arc,
    thread,
    time::{Duration, Instant},
};

use capture::{Capture, Notice};
use dropped::Dropped;
use frame::Frame;
use helper::Helper;
use popouts::Popouts;
use serde_json::{Value, json};
use server::Server;
use store::Store;
use system::Single;
use tao::{
    dpi::{LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    platform::windows::{IconExtWindows, WindowBuilderExtWindows, WindowExtWindows},
    window::{Fullscreen, Icon, Theme, Window, WindowBuilder, WindowId},
};
use wry::{
    MemoryUsageLevel, PageLoadEvent, PermissionKind, PermissionResponse, WebContext, WebView,
    WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows,
};

#[derive(Clone)]
enum Message {
    Call {
        id: u64,
        method: String,
        args: Vec<Value>,
    },
    Reply {
        id: u64,
        result: Result<Value, String>,
    },
    Server(server::Event),
    Emit(String, Value),
    Reveal,
    Closed(WindowId),
    Frame(WindowId, Value),
    FrameAct(WindowId, String),
    PageGone,
    Uncover,
}

struct Options {
    home: PathBuf,
    dist: PathBuf,
    entry: PathBuf,
    // [cheesecake] tests name other folders here, so they never touch the T3 Code app's real data
    t3_home: Option<PathBuf>,
    t3_profile: Option<PathBuf>,
}

const RELAUNCHED: &str = "ZENITH_RELAUNCHED";

fn main() {
    if let Err(error) = start() {
        rfd::MessageDialog::new()
            .set_level(rfd::MessageLevel::Error)
            .set_title("Z3 Code")
            .set_description(error)
            .show();
        std::process::exit(1);
    }
}

fn options() -> Result<Options, String> {
    let local = std::env::var_os("LOCALAPPDATA").ok_or("LOCALAPPDATA is not set.")?;
    // [cheesecake] a packed copy keeps its files beside the exe; else use the checkout
    let packed = std::env::current_exe()
        .ok()
        .and_then(|exe| Some(exe.parent()?.join("resources")))
        .filter(|folder| folder.is_dir());
    let source = PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../../../t3code-mata"));
    // [cheesecake] made by build.ps1; starts much faster than the source
    let bundle = source.join("apps/server/build/rust/bin.mjs");
    let server = if bundle.is_file() {
        bundle
    } else {
        source.join("apps/server/src/bin.ts")
    };
    let mut options = Options {
        // [cheesecake] its own data: a newer server must not upgrade the Electron app's database
        home: PathBuf::from(local).join("t3-zenith/home"),
        dist: packed
            .as_ref()
            .map_or(source.join("apps/web/dist"), |p| p.join("web")),
        entry: packed.as_ref().map_or(server, |p| p.join("server/bin.mjs")),
        t3_home: None,
        t3_profile: None,
    };
    let mut args = std::env::args_os().skip(1);
    while let Some(name) = args.next() {
        let slot = match name.to_str() {
            Some("--home") => &mut options.home,
            Some("--web") => &mut options.dist,
            Some("--server") => &mut options.entry,
            Some("--t3-home") => options.t3_home.insert(PathBuf::new()),
            Some("--t3-profile") => options.t3_profile.insert(PathBuf::new()),
            _ => return Err(format!("Unknown option: {}", name.to_string_lossy())),
        };
        let value = args.next().ok_or("An option needs a path after it.")?;
        *slot = std::path::absolute(value).map_err(|e| e.to_string())?;
    }
    if !options.dist.join("index.html").is_file() {
        return Err(format!("The web UI is missing: {}", options.dist.display()));
    }
    if !options.entry.is_file() {
        return Err(format!(
            "The T3 server is missing: {}",
            options.entry.display()
        ));
    }
    Ok(options)
}

fn start() -> Result<(), String> {
    let Options {
        home,
        dist,
        entry,
        t3_home,
        t3_profile,
    } = options()?;
    let mut single = Single::claim(&home);
    // [cheesecake] after a relaunch the old copy needs a moment to be gone
    let mut tries = if std::env::var_os(RELAUNCHED).is_some() {
        50
    } else {
        0
    };
    while single.is_none() && tries > 0 {
        thread::sleep(Duration::from_millis(100));
        single = Single::claim(&home);
        tries -= 1;
    }
    let Some(single) = single else {
        return Ok(());
    };
    // [cheesecake] before anything opens the data folder
    if let Err(error) = store::take_import(&home) {
        rfd::MessageDialog::new()
            .set_level(rfd::MessageLevel::Warning)
            .set_title("Z3 Code")
            .set_description(format!(
                "The import could not be put in place, so your earlier data is still here.\n\n{error}"
            ))
            .show();
    }
    let mut store = Store::open(home).map_err(|e| e.to_string())?;
    let installed = share::T3::find(t3_home, t3_profile);
    let can_share = installed.is_some();
    let t3 = installed.filter(|_| store.shared());
    if let Some(t3) = &t3 {
        std::fs::create_dir_all(&t3.home).map_err(|e| e.to_string())?;
        store.data.clone_from(&t3.home);
    }
    let store = Arc::new(store);
    let helper_entry = entry
        .with_file_name("rustShell/helper")
        .with_extension(entry.extension().unwrap_or_default());
    let server = Arc::new(Server::new(entry, store.clone(), t3)?);

    let event_loop = EventLoopBuilder::<Message>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let local = store.local();
    // [cheesecake] before the window: Node starts while WebView2 does
    if local {
        let (server, proxy) = (server.clone(), proxy.clone());
        thread::spawn(move || {
            server.watch(|event| drop(proxy.send_event(Message::Server(event))));
        });
    }
    single.on_second({
        let proxy = proxy.clone();
        move || drop(proxy.send_event(Message::Reveal))
    });
    let helper = Arc::new(Helper::new(
        helper_entry,
        store.home.join("userdata/ssh-launcher-id"),
        {
            let proxy = proxy.clone();
            move |event, value| drop(proxy.send_event(Message::Emit(event, value)))
        },
    ));
    let capture = Capture::new(store.shell.join("captures"), {
        let proxy = proxy.clone();
        move |notice| {
            drop(proxy.send_event(match notice {
                Notice::Event(event) => Message::Emit("snapShot".into(), event),
                Notice::Reveal => Message::Reveal,
            }));
        }
    });
    capture.apply(&store.client_settings().unwrap_or_default());
    system::on_resume({
        let proxy = proxy.clone();
        move || drop(proxy.send_event(Message::Emit("systemResume".into(), Value::Null)))
    });
    let saved = store.window();
    let window = open_window(&event_loop, &saved)?;
    system::ignore_lone_alt(window.hwnd());
    let mut back = color(&saved["back"]).unwrap_or(match window.theme() {
        Theme::Light => [255; 3],
        _ => [0; 3],
    });
    let frame = Frame::new(window.hwnd(), back, true, {
        let (proxy, id) = (proxy.clone(), window.id());
        move |look| drop(proxy.send_event(Message::Frame(id, look)))
    });
    window.set_visible(true);
    let mut zoom = saved["zoom"].as_f64().unwrap_or(1.0).clamp(0.3, 3.0);
    let popouts = Popouts::new(
        (*event_loop).clone(),
        proxy.clone(),
        dist.clone(),
        zoom,
        back,
    );
    let mut context = WebContext::new(Some(store.shell.join("webview")));
    let bootstraps = if local {
        server.bootstraps(false)
    } else {
        json!([])
    };
    let state = json!({
        "branding": { "baseName": "Z3 Code", "stageLabel": "Alpha", "displayName": "Z3 Code" },
        "version": env!("CARGO_PKG_VERSION"),
        "languages": sys_locale::get_locales().collect::<Vec<_>>(),
        "bootstraps": bootstraps,
        "local": local,
        "fullscreen": false,
        "scale": window.scale_factor(),
        "back": back,
    });
    let scripts = [
        include_str!("bridge.js").replace("__STATE__", &state.to_string()),
        include_str!("frame.js").replace("__LOOK__", &frame.look().to_string()),
        include_str!("splash.js").to_owned(),
    ];
    let webview = open_webview(&window, &mut context, dist, scripts, back, &proxy, &popouts)?;
    frame.cover();
    let _ = webview.set_visible(true);
    // [cheesecake] the logo stays until the page has its own; this is for a page that never says so
    thread::spawn({
        let proxy = proxy.clone();
        move || {
            thread::sleep(Duration::from_secs(5));
            let _ = proxy.send_event(Message::Uncover);
        }
    });
    webview.zoom(zoom).map_err(|e| e.to_string())?;

    let mut ready = false;
    let mut covered = true;
    let mut away = false;
    let mut hidden = false;
    // [cheesecake] when to look again whether other windows cover this one; never while minimised
    let mut look_at = Some(Instant::now());
    let mut relaunch = false;
    let mut trackpad: Option<touchpad::Reader> = None;

    event_loop.run(move |event, _, flow| {
        let eval = |script: String| drop(webview.evaluate_script(&script));
        // [cheesecake] a page nobody can see stops drawing, as in a browser's background tab
        let mut hide = |now: bool| {
            if now != hidden {
                hidden = now;
                eval(format!("__zenith.away({now})"));
            }
        };
        if look_at.is_some_and(|at| at <= Instant::now()) {
            // [cheesecake] the main page also draws the small windows
            let covered = popouts.none() && system::covered(window.hwnd());
            hide(covered);
            look_at =
                Some(Instant::now() + Duration::from_millis(if covered { 150 } else { 2000 }));
        }
        *flow = look_at.map_or(ControlFlow::Wait, ControlFlow::WaitUntil);
        match event {
            Event::UserEvent(Message::Reply { id, result }) => eval(reply(id, result)),
            Event::UserEvent(Message::Emit(name, value)) => {
                eval(format!("__zenith.emit({},{value})", json!(name)));
            }
            Event::UserEvent(Message::Reveal) => reveal(&window),
            Event::UserEvent(Message::Closed(id)) => popouts.close(id),
            Event::UserEvent(Message::PageGone) => drop(trackpad.take()),
            Event::UserEvent(Message::Uncover) => {
                if std::mem::take(&mut covered) {
                    let _ = webview.focus();
                    frame.drop_logo();
                }
            }
            Event::UserEvent(Message::Frame(id, look)) => {
                let script = format!("window.__frame?.({look})");
                if id == window.id() {
                    eval(script);
                } else {
                    popouts.eval(id, &script);
                }
            }
            Event::UserEvent(Message::FrameAct(id, action)) => popouts.act(id, &action),
            Event::UserEvent(Message::Server(event)) => match event {
                server::Event::Ready => {
                    ready = true;
                    eval(format!(
                        "__zenith.set({})",
                        json!({ "bootstraps": server.bootstraps(true) })
                    ));
                }
                server::Event::Down => {
                    ready = false;
                    eval(format!(
                        "__zenith.set({})",
                        json!({ "bootstraps": server.bootstraps(false) })
                    ));
                }
                server::Event::Failed(text) => {
                    rfd::MessageDialog::new()
                        .set_level(rfd::MessageLevel::Error)
                        .set_title("Z3 Code")
                        .set_description(text)
                        .set_parent(&window)
                        .show();
                    *flow = ControlFlow::ExitWithCode(1);
                }
            },
            Event::UserEvent(Message::Call { id, method, args }) => {
                let arg = |i: usize| args.get(i).unwrap_or(&Value::Null);
                let mut result = Ok(Value::Null);
                match method.as_str() {
                    "contextMenu" => {
                        result = menu::show(window.hwnd(), arg(0), arg(1)).map(|c| json!(c));
                    }
                    "pickFolder" | "pickFavicon" | "pickThemeFiles" => {
                        return pick(&method, arg(0), &window, id, &proxy);
                    }
                    "revealWindow" => reveal(&window),
                    "frame" => {
                        frame::act(window.hwnd(), arg(0).as_str().unwrap_or_default());
                        return;
                    }
                    "painted" => {
                        let _ = proxy.send_event(Message::Uncover);
                        // [cheesecake] a reloaded page starts from what was true at launch
                        let on = window.fullscreen().is_some();
                        let now = json!({
                            "bootstraps": if local { server.bootstraps(ready) } else { json!([]) },
                            "fullscreen": on,
                            "scale": window.scale_factor(),
                        });
                        eval(format!(
                            "__zenith.set({now});window.__frame?.({})",
                            frame.look()
                        ));
                    }
                    "look" => {
                        back = color(arg(0)).unwrap_or(back);
                        frame.set_back(back);
                        popouts.set_back(back);
                    }
                    "fileDrag" => {
                        // [cheesecake] only files of this computer's own server
                        let ours = store
                            .environment_id()
                            .is_some_and(|id| *arg(0) == json!(id));
                        let path = arg(1).as_str().unwrap_or_default();
                        result = Ok(json!(
                            ours && system::drag_file(window.hwnd(), path.as_ref())
                        ));
                    }
                    "setLocal" => {
                        let on = *arg(0) != json!(false);
                        result = store.set_local(on).map(|()| Value::Null);
                        relaunch = result.is_ok() && on != local;
                    }
                    "sharing" => {
                        let on = store.data != store.home;
                        result = Ok(json!({ "available": can_share, "on": on }));
                    }
                    "setSharing" => {
                        result = store
                            .set_shared(*arg(0) == json!(true))
                            .map(|()| Value::Null);
                        relaunch = result.is_ok();
                    }
                    "relaunch" => relaunch = true,
                    "allowPopout" => popouts.allow(arg(0).as_str().unwrap_or_default()),
                    "revealPopout" => popouts.reveal(arg(0).as_str().unwrap_or_default()),
                    "setTheme" => {
                        let (frame, page) = match arg(0).as_str() {
                            Some("dark") => (Some(Theme::Dark), wry::Theme::Dark),
                            Some("light") => (Some(Theme::Light), wry::Theme::Light),
                            _ => (None, wry::Theme::Auto),
                        };
                        window.set_theme(frame);
                        popouts.set_theme(frame);
                        result = webview
                            .set_theme(page)
                            .map(|()| Value::Null)
                            .map_err(|e| e.to_string());
                    }
                    "setBadge" => {
                        let icon = arg(1)
                            .as_str()
                            .and_then(calls::decode_data_url)
                            .and_then(|(rgba, w, h)| Icon::from_rgba(rgba, w, h).ok());
                        window.set_overlay_icon(icon.as_ref());
                    }
                    "zoom" => {
                        zoom = match arg(0).as_i64() {
                            Some(1) => zoom * 1.1,
                            Some(-1) => zoom / 1.1,
                            _ => 1.0,
                        }
                        .clamp(0.3, 3.0);
                        popouts.set_zoom(zoom);
                        result = webview
                            .zoom(zoom)
                            .map(|()| Value::Null)
                            .map_err(|e| e.to_string());
                    }
                    "toggleFullscreen" => {
                        let on = window.fullscreen().is_none();
                        window.set_fullscreen(on.then_some(Fullscreen::Borderless(None)));
                        eval(format!(
                            "__zenith.set({{fullscreen:{on}}});__zenith.emit('fullscreen',{on})"
                        ));
                    }
                    "trackpad" => {
                        drop(trackpad.take());
                        if *arg(0) == json!(true) {
                            let pointer = arg(1)["x"].as_f64().zip(arg(1)["y"].as_f64());
                            let quiet = *arg(2) == json!(true);
                            let proxy = proxy.clone();
                            let reader =
                                touchpad::Reader::start(window.hwnd(), pointer, quiet, move |v| {
                                    drop(
                                        proxy
                                            .send_event(Message::Emit("trackpadTouches".into(), v)),
                                    );
                                });
                            result = reader.map(|reader| {
                                trackpad = Some(reader);
                                Value::Null
                            });
                        }
                    }
                    "devtools" => webview.open_devtools(),
                    "paste" => {
                        let text = arboard::Clipboard::new()
                            .and_then(|mut c| c.get_text())
                            .unwrap_or_default();
                        eval(paste_script(&text));
                    }
                    _ => {
                        let (server, store, helper, proxy) =
                            (server.clone(), store.clone(), helper.clone(), proxy.clone());
                        let capture = capture.clone();
                        thread::spawn(move || {
                            let result =
                                calls::run(&method, &args, &server, &store, &helper, &capture);
                            let _ = proxy.send_event(Message::Reply { id, result });
                        });
                        return;
                    }
                }
                eval(reply(id, result));
                if relaunch {
                    store.set_window(&window_state(&window, &frame, back, zoom));
                    window.set_visible(false);
                    *flow = ControlFlow::Exit;
                }
            }
            Event::WindowEvent {
                window_id, event, ..
            } if window_id != window.id() => popouts.event(window_id, &event),
            Event::WindowEvent { event, .. } => match event {
                WindowEvent::CloseRequested => {
                    store.set_window(&window_state(&window, &frame, back, zoom));
                    window.set_visible(false);
                    *flow = ControlFlow::Exit;
                }
                // [cheesecake] minimised: the page also gives back memory it can spare
                WindowEvent::Resized(_) if away != window.is_minimized() => {
                    away = !away;
                    hide(away);
                    look_at = (!away).then(Instant::now);
                    let _ = webview.set_memory_usage_level(if away {
                        MemoryUsageLevel::Low
                    } else {
                        MemoryUsageLevel::Normal
                    });
                    eval(format!("__zenith.emit('hidden',{away})"));
                }
                WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
                    eval(format!("__zenith.set({{scale:{scale_factor}}})"));
                }
                WindowEvent::Focused(true) => {
                    hide(away);
                    let _ = webview.focus();
                    eval("__zenith.emit('badgeClear')".into());
                }
                _ => {}
            },
            Event::LoopDestroyed => {
                drop(trackpad.take());
                server.kill();
                // [cheesecake] only now is the data folder free for the next copy
                if relaunch && let Ok(exe) = std::env::current_exe() {
                    let _ = std::process::Command::new(exe)
                        .args(std::env::args_os().skip(1))
                        .env(RELAUNCHED, "1")
                        .spawn();
                }
            }
            _ => {}
        }
    })
}

fn icon() -> Option<Icon> {
    Icon::from_resource(1, None).ok()
}

fn reveal(window: &Window) {
    window.set_minimized(false);
    window.set_focus();
}

fn open_window(
    event_loop: &tao::event_loop::EventLoop<Message>,
    saved: &Value,
) -> Result<Window, String> {
    let number = |name: &str| saved[name].as_f64();
    let mut builder = WindowBuilder::new()
        .with_title("Z3 Code")
        .with_window_icon(icon())
        .with_min_inner_size(LogicalSize::new(480.0, 400.0))
        .with_inner_size(LogicalSize::new(1280.0, 820.0))
        .with_visible(false)
        .with_drag_and_drop(false);
    if let (Some(width), Some(height)) = (number("width"), number("height")) {
        builder = builder.with_inner_size(PhysicalSize::new(width, height));
    }
    if let (Some(x), Some(y)) = (number("x"), number("y")) {
        // [cheesecake] skip a position on a screen that is gone
        let visible = event_loop.available_monitors().any(|monitor| {
            let (at, size) = (monitor.position(), monitor.size());
            let (left, top) = (f64::from(at.x), f64::from(at.y));
            x + 100.0 >= left
                && x + 100.0 < left + f64::from(size.width)
                && y >= top - 20.0
                && y < top + f64::from(size.height) - 40.0
        });
        if visible {
            builder = builder.with_position(PhysicalPosition::new(x, y));
        }
    }
    builder
        .with_maximized(saved["maximized"] == true)
        .build(event_loop)
        .map_err(|e| e.to_string())
}

fn color(value: &Value) -> Option<[u8; 3]> {
    let part = |i: usize| u8::try_from(value[i].as_u64()?).ok();
    Some([part(0)?, part(1)?, part(2)?])
}

fn window_state(window: &Window, frame: &Frame, back: [u8; 3], zoom: f64) -> Value {
    let size = window.inner_size();
    let at = window.outer_position().unwrap_or_default();
    let mut state = json!({ "zoom": zoom, "maximized": window.is_maximized(), "back": back });
    if !window.is_maximized() && !window.is_minimized() && window.fullscreen().is_none() {
        state["width"] = json!(size.width);
        state["height"] = json!(size.height.saturating_sub(frame.extra_height()));
        state["x"] = json!(at.x);
        state["y"] = json!(at.y);
    }
    state
}

fn open_webview(
    window: &Window,
    context: &mut WebContext,
    dist: PathBuf,
    scripts: [String; 3],
    [red, green, blue]: [u8; 3],
    proxy: &EventLoopProxy<Message>,
    popouts: &Popouts,
) -> Result<WebView, String> {
    let (proxy, gone) = (proxy.clone(), proxy.clone());
    let (popouts, old) = (popouts.clone(), popouts.clone());
    let dropped = Dropped::default();
    let paths = dropped.clone();
    let mut builder = WebViewBuilder::new_with_web_context(context);
    #[cfg(feature = "inspect")]
    {
        builder = builder.with_additional_browser_args(
            "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port=9333",
        );
    }
    for script in scripts {
        builder = builder.with_initialization_script(script);
    }
    let webview = builder
        .with_visible(false)
        .with_asynchronous_custom_protocol("zenith".into(), move |_, request, responder| {
            let (dist, paths) = (dist.clone(), paths.clone());
            thread::spawn(move || {
                let reply = match request.uri().path().strip_prefix(dropped::ROUTE) {
                    Some(id) => assets::text(paths.take(id)),
                    None => assets::serve(&dist, &request),
                };
                responder.respond(reply);
            });
        })
        .with_ipc_handler(move |request| {
            // [cheesecake] only our own page may call Rust
            if !is_own(&request.uri().to_string()) {
                return;
            }
            let Ok(mut call) = serde_json::from_str::<Value>(request.body()) else {
                return;
            };
            let (Some(id), Some(method)) = (call["id"].as_u64(), call["method"].as_str()) else {
                return;
            };
            let method = method.to_owned();
            let args = match call["args"].take() {
                Value::Array(args) => args,
                _ => Vec::new(),
            };
            let _ = proxy.send_event(Message::Call { id, method, args });
        })
        .with_navigation_handler(|url| {
            let own = is_own(&url) || url == "about:blank";
            if !own {
                calls::open_external(&url);
            }
            own
        })
        .with_new_window_req_handler(move |url, features| popouts.request(&url, features))
        .with_on_page_load_handler(move |event, _| {
            // [cheesecake] a reloaded page cannot draw into its old windows
            if matches!(event, PageLoadEvent::Started) {
                old.close_all();
                let _ = gone.send_event(Message::PageGone);
            }
        })
        .with_permission_handler(permit)
        .with_autoplay(true)
        .with_devtools(true)
        .with_browser_accelerator_keys(false)
        .with_background_color((red, green, blue, 255))
        .with_url("zenith://localhost/")
        .build(window)
        .map_err(|e| format!("Could not start WebView2: {e}"))?;
    dropped
        .listen(&webview.webview())
        .map_err(|e| e.to_string())?;
    modframes::guard(&webview.webview()).map_err(|e| e.to_string())?;
    Ok(webview)
}

fn permit(kind: PermissionKind) -> PermissionResponse {
    match kind {
        PermissionKind::Microphone
        | PermissionKind::Notifications
        | PermissionKind::ClipboardRead
        | PermissionKind::PointerLock
        | PermissionKind::AutomaticDownloads => PermissionResponse::Allow,
        _ => PermissionResponse::Default,
    }
}

fn is_own(url: &str) -> bool {
    url::Url::parse(url).is_ok_and(|url| {
        url.origin().ascii_serialization() == assets::ORIGIN
            || (url.scheme() == "zenith" && url.host_str() == Some("localhost"))
    })
}

fn reply(id: u64, result: Result<Value, String>) -> String {
    let (ok, value) = match result {
        Ok(value) => (true, value),
        Err(error) => (false, json!(error)),
    };
    format!("__zenith.reply({id},{ok},{value})")
}

fn paste_script(text: &str) -> String {
    format!(
        "((text)=>{{const target=document.activeElement??document.body;\
const data=new DataTransfer();data.setData('text/plain',text);\
const event=new ClipboardEvent('paste',{{clipboardData:data,bubbles:true,cancelable:true}});\
if(target.dispatchEvent(event))document.execCommand('insertText',false,text)}})({})",
        json!(text)
    )
}

fn pick(method: &str, arg: &Value, window: &Window, id: u64, proxy: &EventLoopProxy<Message>) {
    let start = arg
        .as_str()
        .or_else(|| arg["initialPath"].as_str())
        .map(PathBuf::from);
    let mut dialog = rfd::FileDialog::new().set_parent(window);
    if let Some(folder) = start.filter(|p| p.is_dir()) {
        dialog = dialog.set_directory(folder);
    }
    let method = method.to_owned();
    let proxy = proxy.clone();
    thread::spawn(move || {
        let value = match method.as_str() {
            "pickFolder" => json!(dialog.pick_folder()),
            "pickFavicon" => json!(
                dialog
                    .add_filter(
                        "Images",
                        &["svg", "png", "ico", "jpg", "jpeg", "webp", "gif", "avif"]
                    )
                    .pick_file()
            ),
            _ => {
                let themes = std::env::home_dir().map(|h| h.join(".vscode/extensions"));
                if let Some(folder) = themes.filter(|p| p.is_dir()) {
                    dialog = dialog.set_directory(folder);
                }
                dialog
                    .add_filter("JSON", &["json"])
                    .pick_files()
                    .map_or(Value::Null, calls::theme_files)
            }
        };
        let _ = proxy.send_event(Message::Reply {
            id,
            result: Ok(value),
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_our_page_counts_as_ours() {
        assert!(is_own("http://zenith.localhost/index.html#/x"));
        assert!(!is_own("http://zenith.localhost.evil.com/"));
        assert!(!is_own("http://zenith.localhost@evil.com/"));
        assert!(!is_own("https://example.com/"));
    }

    #[test]
    fn replies_are_valid_script() {
        assert_eq!(
            reply(3, Ok(json!("a\"b"))),
            r#"__zenith.reply(3,true,"a\"b")"#
        );
        assert_eq!(
            reply(4, Err("no".into())),
            r#"__zenith.reply(4,false,"no")"#
        );
    }
}
