// [cheesecake] runs T3's own SSH and sign-in code in Node; started on first use
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{ChildStdin, Stdio},
    sync::{Arc, Mutex, mpsc},
    thread,
};

use serde_json::{Value, json};

type Answer = Result<Value, String>;
type Waiting = Arc<Mutex<HashMap<u64, mpsc::Sender<Answer>>>>;

pub struct Helper {
    entry: PathBuf,
    launcher: PathBuf,
    emit: Arc<dyn Fn(String, Value) + Send + Sync>,
    running: Mutex<Option<(ChildStdin, Waiting)>>,
    next: Mutex<u64>,
}

impl Helper {
    pub fn new(
        entry: PathBuf,
        launcher: PathBuf,
        emit: impl Fn(String, Value) + Send + Sync + 'static,
    ) -> Self {
        Self {
            entry,
            launcher,
            emit: Arc::new(emit),
            running: Mutex::default(),
            next: Mutex::default(),
        }
    }

    pub fn call(&self, method: &str, args: &[Value]) -> Answer {
        let id = {
            let mut next = self.next.lock().unwrap();
            *next += 1;
            *next
        };
        let (sender, receiver) = mpsc::channel();
        let line = json!({ "id": id, "method": method, "args": args });
        {
            let mut running = self.running.lock().unwrap();
            // [cheesecake] the second try replaces a helper that has died
            for last in [false, true] {
                if running.is_none() {
                    *running = Some(self.start()?);
                }
                let (stdin, waiting) = running.as_mut().expect("just started");
                waiting.lock().unwrap().insert(id, sender.clone());
                match writeln!(stdin, "{line}") {
                    Ok(()) => break,
                    Err(error) if last => return Err(error.to_string()),
                    Err(_) => *running = None,
                }
            }
        }
        drop(sender);
        receiver
            .recv()
            .unwrap_or_else(|_| Err("The SSH helper stopped.".into()))
    }

    fn start(&self) -> Result<(ChildStdin, Waiting), String> {
        let mut child = crate::server::node()
            .arg(&self.entry)
            .arg(&self.launcher)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("Could not start Node.js: {e}"))?;
        let stdin = child.stdin.take().expect("stdin is piped");
        let stdout = child.stdout.take().expect("stdout is piped");
        let waiting = Waiting::default();
        let (pending, emit) = (waiting.clone(), self.emit.clone());
        thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let Ok(mut message) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                let value = message["value"].take();
                if let Some(id) = message["id"].as_u64() {
                    let answer = match value {
                        value if message["ok"] == true => Ok(value),
                        Value::String(error) => Err(error),
                        other => Err(other.to_string()),
                    };
                    if let Some(sender) = pending.lock().unwrap().remove(&id) {
                        let _ = sender.send(answer);
                    }
                } else if let Some(event) = message["event"].as_str() {
                    emit(event.into(), value);
                } else if let Some(url) = message["open"].as_str() {
                    crate::calls::open_external(url);
                }
            }
            // [cheesecake] dropping the senders wakes every waiting call with an error
            pending.lock().unwrap().clear();
            let _ = child.wait();
        });
        Ok((stdin, waiting))
    }
}
