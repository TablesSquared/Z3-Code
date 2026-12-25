mod composer;
mod pairing;
mod sidebar;
mod theme;
mod timeline;

use std::collections::HashMap;

use futures::StreamExt;
use futures::channel::mpsc::UnboundedReceiver;
use gpui_kit::component::input::{InputEvent, InputState, TextareaState};
use gpui_kit::*;
use tokio::sync::mpsc::UnboundedSender;

use crate::model::{Change, Shell, Thread};
use crate::net::{Command, Event};

#[derive(PartialEq)]
enum Connection {
    Connecting,
    Online,
    Offline { retry_in: u64 },
}

enum Screen {
    Starting,
    Pairing { busy: bool, message: Option<String> },
    Main,
}

pub struct AppView {
    commands: UnboundedSender<Command>,
    screen: Screen,
    connection: Connection,
    shell: Shell,
    sidebar_rows: Vec<sidebar::Entry>,
    thread: Option<Thread>,
    list: ListState,
    link: Entity<InputState>,
    composer: Entity<TextareaState>,
    drafts: HashMap<String, String>,
    /// (thread id, text) waiting for the server to confirm.
    sending: Option<(String, String)>,
    notice: Option<String>,
    _subscriptions: Vec<Subscription>,
}

impl AppView {
    fn new(
        commands: UnboundedSender<Command>,
        mut events: UnboundedReceiver<Event>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        theme::apply(window, cx);
        let link = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("Paste a pairing link")
                .masked(true)
        });
        link.update(cx, |link, cx| link.focus(window, cx));
        let composer = cx.new(|cx| {
            TextareaState::new(window, cx)
                .placeholder("Message")
                .auto_grow(1, 8)
                .submit_on_enter(true)
        });
        let subscriptions = vec![
            cx.subscribe_in(&link, window, |this, _, event, _, cx| {
                if let InputEvent::PressEnter { .. } = event {
                    this.pair(cx);
                }
            }),
            cx.subscribe_in(&composer, window, |this, _, event, _, cx| {
                if let InputEvent::PressEnter { shift: false, .. } = event {
                    this.send(cx);
                }
            }),
        ];
        // [cheesecake] wakes only when the network has something, so idle costs nothing
        cx.spawn_in(window, async move |this, cx| {
            while let Some(event) = events.next().await {
                if this
                    .update_in(cx, |this, window, cx| this.on_event(event, window, cx))
                    .is_err()
                {
                    break;
                }
            }
        })
        .detach();
        let list = ListState::new(0, ListAlignment::Top, px(400.));
        list.set_follow_mode(FollowMode::Tail);
        Self {
            commands,
            screen: Screen::Starting,
            connection: Connection::Connecting,
            shell: Shell::default(),
            sidebar_rows: Vec::new(),
            thread: None,
            list,
            link,
            composer,
            drafts: HashMap::new(),
            sending: None,
            notice: None,
            _subscriptions: subscriptions,
        }
    }

    fn command(&self, command: Command) {
        let _ = self.commands.send(command);
    }

    fn on_event(&mut self, event: Event, window: &mut Window, cx: &mut Context<Self>) {
        match event {
            Event::SignedOut(message) => {
                self.screen = Screen::Pairing {
                    busy: false,
                    message,
                };
                self.shell = Shell::default();
                self.sidebar_rows.clear();
                self.thread = None;
                self.drafts.clear();
                self.sending = None;
                self.notice = None;
                self.list.reset(0);
                self.set_composer(String::new(), window, cx);
            }
            Event::Pairing => {
                self.screen = Screen::Pairing {
                    busy: true,
                    message: None,
                }
            }
            Event::Connecting => {
                self.screen = Screen::Main;
                self.connection = Connection::Connecting;
                self.link
                    .update(cx, |link, cx| link.set_value("", window, cx));
            }
            Event::Online => {
                self.connection = Connection::Online;
                self.notice = None;
            }
            Event::Offline { retry_in } => self.connection = Connection::Offline { retry_in },
            Event::Shell(item) => {
                self.shell.apply(&item);
                self.sidebar_rows = sidebar::entries(&self.shell);
            }
            Event::Thread { thread_id, item } => {
                if !self.apply_thread_item(&thread_id, &item) {
                    return;
                }
            }
            Event::Sent(result) => match (result, self.sending.take()) {
                (Ok(()), Some((thread_id, text))) => {
                    self.notice = None;
                    let selected = self.thread.as_ref().map(|t| t.id.as_str());
                    if selected != Some(thread_id.as_str()) {
                        self.drafts.remove(&thread_id);
                    } else if self.composer.read(cx).value().trim() == text {
                        self.set_composer(String::new(), window, cx);
                    }
                    self.list.scroll_to_end();
                }
                (Err(message), _) => self.notice = Some(format!("Not sent. {message}")),
                (Ok(()), None) => {}
            },
            Event::Notice(message) => self.notice = Some(message),
        }
        cx.notify();
    }

    /// False when nothing visible changed.
    fn apply_thread_item(&mut self, thread_id: &str, item: &serde_json::Value) -> bool {
        let Some(thread) = self.thread.as_mut().filter(|t| t.id == thread_id) else {
            return false;
        };
        let run = thread.active_run().map(str::to_string);
        match thread.apply(item) {
            Change::None => return run.as_deref() != thread.active_run(),
            Change::Reset => {
                let following = self.list.is_following_tail();
                self.list.reset(thread.rows.len());
                if following {
                    self.list.set_follow_mode(FollowMode::Tail);
                }
            }
            Change::Inserted(index) => self.list.splice(index..index, 1),
            Change::Updated(index) => self.list.remeasure_items(index..index + 1),
            Change::Resync => self.command(Command::Watch(Some(thread_id.to_string()))),
        }
        true
    }

    fn open_thread(&mut self, id: String, window: &mut Window, cx: &mut Context<Self>) {
        if self.thread.as_ref().is_some_and(|t| t.id == id) {
            return;
        }
        if let Some(old) = &self.thread {
            let draft = self.composer.read(cx).value().to_string();
            self.drafts.insert(old.id.clone(), draft);
        }
        let draft = self.drafts.get(&id).cloned().unwrap_or_default();
        self.set_composer(draft, window, cx);
        self.thread = Some(Thread::new(id.clone()));
        self.list.reset(0);
        self.list.set_follow_mode(FollowMode::Tail);
        self.notice = None;
        self.command(Command::Watch(Some(id)));
        self.composer
            .update(cx, |composer, cx| composer.focus(window, cx));
        cx.notify();
    }

    fn set_composer(&self, value: String, window: &mut Window, cx: &mut Context<Self>) {
        self.composer
            .update(cx, |composer, cx| composer.set_value(value, window, cx));
    }

    fn pair(&mut self, cx: &mut Context<Self>) {
        let link = self.link.read(cx).value().to_string();
        if !link.trim().is_empty() && matches!(self.screen, Screen::Pairing { busy: false, .. }) {
            self.command(Command::Pair(link));
        }
    }

    fn send(&mut self, cx: &mut Context<Self>) {
        let Some(thread) = &self.thread else { return };
        let text = self.composer.read(cx).value().trim().to_string();
        if text.is_empty() || self.sending.is_some() {
            return;
        }
        if self.connection != Connection::Online {
            self.notice = Some("Not sent. Not connected.".into());
            cx.notify();
            return;
        }
        let thread_id = thread.id.clone();
        self.sending = Some((thread_id.clone(), text.clone()));
        self.command(Command::Send { thread_id, text });
        cx.notify();
    }

    fn stop(&self) {
        let Some(thread) = &self.thread else { return };
        if let Some(run_id) = thread.active_run() {
            self.command(Command::Stop {
                thread_id: thread.id.clone(),
                run_id: run_id.to_string(),
            });
        }
    }
}

impl Render for AppView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let root = div()
            .size_full()
            .flex()
            .bg(rgb(theme::BACKGROUND))
            .text_color(rgb(theme::FOREGROUND))
            .text_size(px(13.));
        match &self.screen {
            Screen::Starting => root,
            Screen::Pairing { busy, message } => {
                root.child(self.pairing_screen(*busy, message.clone(), cx))
            }
            Screen::Main => root.child(self.sidebar(cx)).child(self.conversation(cx)),
        }
    }
}

/// A flat text button, at least 28 px high.
fn button(id: &'static str, label: &'static str) -> Stateful<Div> {
    div()
        .id(id)
        .h(px(28.))
        .px_3()
        .flex()
        .items_center()
        .justify_center()
        .flex_none()
        .rounded(px(8.))
        .cursor_pointer()
        .hover(|s| s.bg(rgba(theme::SELECTED)))
        .child(label)
}

pub fn run() {
    gpui_kit::application()
        .with_assets(gpui_kit::assets::Assets)
        .run(|cx| {
            gpui_kit::init(cx);
            cx.on_window_closed(|cx, _| {
                if cx.windows().is_empty() {
                    cx.quit();
                }
            })
            .detach();
            let (commands, events) = crate::net::spawn();
            let options = WindowOptions {
                window_bounds: Some(WindowBounds::centered(None, size(px(1100.), px(760.)), cx)),
                titlebar: Some(TitlebarOptions {
                    title: Some("T3 Zenith Native (experimental)".into()),
                    ..Default::default()
                }),
                ..Default::default()
            };
            gpui_kit::open_window(options, cx, move |window, cx| {
                cx.new(|cx| AppView::new(commands, events, window, cx))
            })
            .detach_and_log_err(cx);
        });
}
