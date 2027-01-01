//! Connection task on its own thread. It sleeps until the socket or the UI has something.

use std::time::Duration;

use futures::channel::mpsc::{UnboundedSender as EventSender, unbounded};
use futures::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};
use tokio::time::{Instant, sleep, sleep_until, timeout};
use tokio_tungstenite::tungstenite::Message;

use crate::auth::{self, Session, TicketError};
use crate::protocol::{self, ServerFrame};

pub enum Command {
    Pair(String),
    SignOut,
    Watch(Option<String>),
    Send { thread_id: String, text: String },
    Stop { thread_id: String, run_id: String },
}

pub enum Event {
    SignedOut(Option<String>),
    Pairing,
    Connecting,
    Online,
    Offline {
        retry_in: u64,
    },
    Shell(Value),
    Thread {
        thread_id: String,
        item: Value,
    },
    /// Result of a `Send`; the composer keeps its text until this is Ok.
    Sent(Result<(), String>),
    Notice(String),
}

pub fn spawn() -> (
    UnboundedSender<Command>,
    futures::channel::mpsc::UnboundedReceiver<Event>,
) {
    let (command_tx, command_rx) = unbounded_channel();
    let (event_tx, event_rx) = unbounded();
    std::thread::spawn(move || {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build();
        match runtime {
            Ok(runtime) => runtime.block_on(run(command_rx, event_tx)),
            Err(_) => {
                let _ =
                    event_tx.unbounded_send(Event::Notice("Could not start networking.".into()));
            }
        }
    });
    (command_tx, event_rx)
}

struct Net {
    commands: UnboundedReceiver<Command>,
    events: EventSender<Event>,
    watched: Option<String>,
}

/// Why a connection ended.
enum End {
    Lost,
    SignOut,
    /// The UI is gone.
    Quit,
}

async fn run(commands: UnboundedReceiver<Command>, events: EventSender<Event>) {
    let mut net = Net {
        commands,
        events,
        watched: None,
    };
    let mut session = auth::load();
    if session.is_none() {
        net.emit(Event::SignedOut(None));
    }
    let mut failures = 0u32;
    loop {
        let Some(current) = session.clone() else {
            match net.wait_for_pairing().await {
                Some(paired) => session = Some(paired),
                None => return,
            }
            continue;
        };
        net.emit(Event::Connecting);
        let end = match auth::socket_url(&current).await {
            Ok(url) => net.connect(url, &mut failures).await,
            Err(TicketError::Unreachable) => End::Lost,
            Err(TicketError::Unauthorized) => {
                let _ = auth::forget();
                session = None;
                net.emit(Event::SignedOut(Some(
                    "The session ended. Pair again.".into(),
                )));
                continue;
            }
        };
        let end = match end {
            End::Lost => {
                failures += 1;
                let delay = backoff(failures);
                net.emit(Event::Offline { retry_in: delay });
                net.wait(delay).await
            }
            other => other,
        };
        match end {
            End::Quit => return,
            End::SignOut => {
                let message = auth::forget().err();
                session = None;
                net.watched = None;
                failures = 0;
                net.emit(Event::SignedOut(message));
            }
            End::Lost => {}
        }
    }
}

fn backoff(failures: u32) -> u64 {
    (1u64 << failures.saturating_sub(1).min(5)).min(30)
}

impl Net {
    fn emit(&self, event: Event) {
        let _ = self.events.unbounded_send(event);
    }

    async fn wait_for_pairing(&mut self) -> Option<Session> {
        loop {
            match self.commands.recv().await? {
                Command::Pair(link) => {
                    self.emit(Event::Pairing);
                    match auth::pair(&link)
                        .await
                        .and_then(|s| auth::save(&s).map(|()| s))
                    {
                        Ok(session) => return Some(session),
                        Err(message) => self.emit(Event::SignedOut(Some(message))),
                    }
                }
                Command::Watch(thread) => self.watched = thread,
                _ => {}
            }
        }
    }

    /// Backoff pause that still answers the UI.
    async fn wait(&mut self, seconds: u64) -> End {
        let until = Instant::now() + Duration::from_secs(seconds);
        loop {
            tokio::select! {
                () = sleep_until(until) => return End::Lost,
                command = self.commands.recv() => match command {
                    None => return End::Quit,
                    Some(Command::SignOut) => return End::SignOut,
                    Some(Command::Watch(thread)) => self.watched = thread,
                    Some(Command::Send { .. }) => self.emit(Event::Sent(Err("Not connected.".into()))),
                    Some(Command::Stop { .. }) => self.emit(Event::Notice("Not connected.".into())),
                    Some(Command::Pair(_)) => {}
                },
            }
        }
    }

    async fn connect(&mut self, url: String, failures: &mut u32) -> End {
        let connecting = tokio_tungstenite::connect_async(url);
        let Ok(Ok((mut socket, _))) = timeout(Duration::from_secs(15), connecting).await else {
            return End::Lost;
        };
        let mut next_id = 0u64;
        let mut id = move || {
            next_id += 1;
            next_id.to_string()
        };
        let shell_id = id();
        let mut thread_sub: Option<(String, String)> = None;
        let mut send_id: Option<String> = None;
        let mut outbox = vec![protocol::request(
            &shell_id,
            protocol::SUBSCRIBE_SHELL,
            json!({}),
        )];
        if let Some(thread) = self.watched.clone() {
            let rid = id();
            outbox.push(subscribe_thread(&rid, &thread));
            thread_sub = Some((rid, thread));
        }

        let mut online = false;
        let mut last_frame = Instant::now();
        let mut ping_at = last_frame + PING;
        let end = 'connection: loop {
            for message in outbox.drain(..) {
                if socket.send(Message::text(message)).await.is_err() {
                    break 'connection End::Lost;
                }
            }
            tokio::select! {
                () = sleep_until(ping_at) => {
                    // [cheesecake] the server heartbeats every 20 s, so silence this long means dead
                    if last_frame.elapsed() > PING * 3 {
                        break End::Lost;
                    }
                    ping_at = Instant::now() + PING;
                    outbox.push(protocol::ping());
                }
                command = self.commands.recv() => match command {
                    None => break End::Quit,
                    Some(Command::SignOut) => break End::SignOut,
                    Some(Command::Pair(_)) => {}
                    Some(Command::Watch(thread)) => {
                        self.watched = thread.clone();
                        if let Some((rid, _)) = thread_sub.take() {
                            outbox.push(protocol::interrupt(&rid));
                        }
                        if let Some(thread) = thread {
                            let rid = id();
                            outbox.push(subscribe_thread(&rid, &thread));
                            thread_sub = Some((rid, thread));
                        }
                    }
                    Some(Command::Send { thread_id, text }) => {
                        let rid = id();
                        let command = protocol::send_message(&thread_id, &text);
                        outbox.push(protocol::request(&rid, protocol::DISPATCH_COMMAND, command));
                        send_id = Some(rid);
                    }
                    Some(Command::Stop { thread_id, run_id }) => {
                        let command = protocol::interrupt_run(&thread_id, &run_id);
                        outbox.push(protocol::request(&id(), protocol::DISPATCH_COMMAND, command));
                    }
                },
                message = socket.next() => {
                    let text = match message {
                        Some(Ok(Message::Text(text))) => text,
                        Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break End::Lost,
                        Some(Ok(_)) => {
                            last_frame = Instant::now();
                            continue;
                        }
                    };
                    last_frame = Instant::now();
                    for frame in protocol::decode(text.as_str()) {
                        match frame {
                            ServerFrame::Chunk { request_id, values } => {
                                outbox.push(protocol::ack(&request_id));
                                if request_id == shell_id {
                                    if !online {
                                        online = true;
                                        *failures = 0;
                                        self.emit(Event::Online);
                                    }
                                    values.into_iter().for_each(|v| self.emit(Event::Shell(v)));
                                } else if let Some((rid, thread)) = &thread_sub
                                    && *rid == request_id
                                {
                                    for item in values {
                                        self.emit(Event::Thread { thread_id: thread.clone(), item });
                                    }
                                }
                            }
                            ServerFrame::Exit { request_id, error } => {
                                if send_id.as_ref() == Some(&request_id) {
                                    send_id = None;
                                    self.emit(Event::Sent(error.map_or(Ok(()), Err)));
                                } else if request_id == shell_id {
                                    break 'connection End::Lost;
                                } else if let Some(error) = error
                                    // [cheesecake] an interrupted old subscription also exits; ignore it
                                    && !error.starts_with("Request failed")
                                {
                                    self.emit(Event::Notice(error));
                                }
                            }
                            ServerFrame::Defect(message) => self.emit(Event::Notice(message)),
                            ServerFrame::Other => {}
                        }
                    }
                }
            }
        };
        if send_id.is_some() {
            self.emit(Event::Sent(Err(
                "The connection dropped before the server confirmed.".into(),
            )));
        }
        let _ = timeout(Duration::from_secs(1), socket.close(None)).await;
        // [cheesecake] short pause so a server that closes at once cannot spin the loop
        sleep(Duration::from_millis(200)).await;
        end
    }
}

const PING: Duration = Duration::from_secs(20);

fn subscribe_thread(request_id: &str, thread_id: &str) -> String {
    let payload = json!({"threadId": thread_id, "acceptTextDeltas": true});
    protocol::request(request_id, protocol::SUBSCRIBE_THREAD, payload)
}
