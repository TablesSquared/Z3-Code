//! Effect RPC over WebSocket, JSON serialization (one message or an array per frame).

use serde_json::{Value, json};

pub const SUBSCRIBE_SHELL: &str = "orchestration.subscribeShell";
pub const SUBSCRIBE_THREAD: &str = "orchestration.subscribeThread";
pub const DISPATCH_COMMAND: &str = "orchestration.dispatchCommand";

#[derive(Debug, PartialEq)]
pub enum ServerFrame {
    /// Stream values; each chunk must be acked.
    Chunk {
        request_id: String,
        values: Vec<Value>,
    },
    /// End of a request. `error` is None on success.
    Exit {
        request_id: String,
        error: Option<String>,
    },
    Defect(String),
    /// Pong, or anything newer than this client.
    Other,
}

// [cheesecake] never fails: unknown or broken input becomes Other or is dropped
pub fn decode(text: &str) -> Vec<ServerFrame> {
    let Ok(value) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    match value {
        Value::Array(items) => items.into_iter().map(decode_one).collect(),
        other => vec![decode_one(other)],
    }
}

fn request_id(value: &Value) -> String {
    match &value["requestId"] {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

fn decode_one(mut value: Value) -> ServerFrame {
    match value["_tag"].as_str() {
        Some("Chunk") => {
            let request_id = request_id(&value);
            let values = match value["values"].take() {
                Value::Array(values) => values,
                _ => Vec::new(),
            };
            ServerFrame::Chunk { request_id, values }
        }
        Some("Exit") => {
            let error = (value["exit"]["_tag"] != "Success").then(|| exit_error(&value["exit"]));
            ServerFrame::Exit {
                request_id: request_id(&value),
                error,
            }
        }
        Some("Defect") | Some("ClientProtocolError") => {
            ServerFrame::Defect("The server rejected a request.".into())
        }
        _ => ServerFrame::Other,
    }
}

fn exit_error(exit: &Value) -> String {
    let cause = &exit["cause"][0];
    let detail = [
        &cause["error"]["message"],
        &cause["error"]["_tag"],
        &cause["defect"]["message"],
    ]
    .into_iter()
    .find_map(Value::as_str);
    detail.unwrap_or("Request failed").to_string()
}

pub fn request(id: &str, method: &str, payload: Value) -> String {
    json!({"_tag": "Request", "id": id, "tag": method, "payload": payload, "headers": []})
        .to_string()
}

pub fn ack(request_id: &str) -> String {
    json!({"_tag": "Ack", "requestId": request_id}).to_string()
}

pub fn interrupt(request_id: &str) -> String {
    json!({"_tag": "Interrupt", "requestId": request_id}).to_string()
}

pub fn ping() -> String {
    r#"{"_tag":"Ping"}"#.to_string()
}

fn new_id(prefix: &str) -> String {
    format!("{prefix}:{}", uuid::Uuid::new_v4())
}

pub fn send_message(thread_id: &str, text: &str) -> Value {
    json!({
        "type": "message.dispatch",
        "commandId": new_id("command"),
        "createdBy": "user",
        "creationSource": "web",
        "threadId": thread_id,
        "messageId": new_id("message"),
        "text": text,
        "attachments": [],
        "deliveryIntent": "auto",
        "dispatchMode": {"type": "start_immediately"},
    })
}

pub fn interrupt_run(thread_id: &str, run_id: &str) -> Value {
    json!({
        "type": "run.interrupt",
        "commandId": new_id("command"),
        "threadId": thread_id,
        "runId": run_id,
    })
}
