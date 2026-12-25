//! Client state built from shell and thread stream items. Every field is read leniently.

use std::collections::HashMap;

use serde_json::Value;

fn text(value: &Value, key: &str) -> String {
    value[key].as_str().unwrap_or_default().to_string()
}

#[derive(Clone, Debug)]
pub struct Project {
    pub id: String,
    pub title: String,
}

#[derive(Clone, Debug)]
pub struct ThreadInfo {
    pub id: String,
    pub title: String,
    pub running: bool,
    pub pending_request: bool,
    sort_key: String,
}

#[derive(Default)]
pub struct Shell {
    pub projects: Vec<Project>,
    raw_threads: HashMap<String, Value>,
}

impl Shell {
    pub fn apply(&mut self, item: &Value) {
        match item["kind"].as_str() {
            // [cheesecake] a later project-metadata snapshot has empty thread lists, so merge it
            Some("snapshot") if !item["resolvedRepositoryIdentityRoots"].is_null() => {
                for project in item["snapshot"]["projects"]
                    .as_array()
                    .into_iter()
                    .flatten()
                {
                    self.upsert_project(project);
                }
            }
            Some("snapshot") => {
                let snapshot = &item["snapshot"];
                self.projects.clear();
                self.raw_threads.clear();
                for project in snapshot["projects"].as_array().into_iter().flatten() {
                    self.upsert_project(project);
                }
                for thread in snapshot["threads"].as_array().into_iter().flatten() {
                    self.upsert_thread(thread);
                }
            }
            Some("project.updated") => self.upsert_project(&item["project"]),
            Some("project.removed") => {
                let id = text(item, "projectId");
                self.projects.retain(|p| p.id != id);
            }
            Some("thread.updated") => {
                if item["location"] == "archive" {
                    self.raw_threads.remove(&text(&item["thread"], "id"));
                } else {
                    self.upsert_thread(&item["thread"]);
                }
            }
            Some("thread.patched") => {
                let thread = self.raw_threads.get_mut(&text(item, "threadId"));
                if let (Some(Value::Object(thread)), Value::Object(patch)) =
                    (thread, &item["patch"])
                {
                    thread.extend(patch.clone());
                }
            }
            Some("thread.removed") => {
                self.raw_threads.remove(&text(item, "threadId"));
            }
            _ => {}
        }
    }

    fn upsert_project(&mut self, value: &Value) {
        let project = Project {
            id: text(value, "id"),
            title: text(value, "title"),
        };
        if project.id.is_empty() {
            return;
        }
        match self.projects.iter_mut().find(|p| p.id == project.id) {
            Some(slot) => *slot = project,
            None => self.projects.push(project),
        }
    }

    fn upsert_thread(&mut self, value: &Value) {
        let id = text(value, "id");
        if !id.is_empty() {
            self.raw_threads.insert(id, value.clone());
        }
    }

    pub fn thread(&self, id: &str) -> Option<ThreadInfo> {
        self.raw_threads.get(id).map(info)
    }

    /// Visible threads of one project, newest activity first.
    pub fn threads_of(&self, project_id: &str) -> Vec<ThreadInfo> {
        let mut threads: Vec<ThreadInfo> = self
            .raw_threads
            .values()
            .filter(|t| t["projectId"] == project_id)
            .filter(|t| t["archivedAt"].is_null() && t["deletedAt"].is_null())
            // [cheesecake] subagent threads stay out of the sidebar, like the web app
            .filter(|t| t["lineage"]["relationshipToParent"] != "subagent")
            .map(info)
            .collect();
        threads.sort_by(|a, b| b.sort_key.cmp(&a.sort_key).then_with(|| a.id.cmp(&b.id)));
        threads
    }
}

fn info(value: &Value) -> ThreadInfo {
    let sort_key = value["latestUserMessageAt"]
        .as_str()
        .or_else(|| value["createdAt"].as_str())
        .unwrap_or_default()
        .to_string();
    ThreadInfo {
        id: text(value, "id"),
        title: text(value, "title"),
        running: matches!(
            value["status"].as_str(),
            Some("preparing" | "starting" | "running" | "waiting")
        ),
        pending_request: !value["pendingRuntimeRequest"].is_null(),
        sort_key,
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum RowKind {
    User,
    Assistant,
    Tool,
    Notice,
    Error,
}

#[derive(Clone, Debug)]
pub struct Row {
    pub id: String,
    pub message_id: String,
    pub run_id: String,
    ordinal: i64,
    pub kind: RowKind,
    /// Markdown for messages, the one-line detail for everything else.
    pub text: String,
    pub label: String,
    pub status: String,
}

/// What a thread item did to the rows, so the list can remeasure only that.
#[derive(Debug, PartialEq)]
pub enum Change {
    None,
    Reset,
    Inserted(usize),
    Updated(usize),
    /// A text delta does not line up; subscribe again.
    Resync,
}

#[derive(Default)]
pub struct Thread {
    pub id: String,
    pub rows: Vec<Row>,
    /// run id -> (ordinal, status)
    runs: HashMap<String, (i64, String)>,
    pub loaded: bool,
}

impl Thread {
    pub fn new(id: String) -> Self {
        Self {
            id,
            ..Self::default()
        }
    }

    /// The newest run that Stop would interrupt.
    pub fn active_run(&self) -> Option<&str> {
        self.runs
            .iter()
            .filter(|(_, (_, status))| {
                matches!(
                    status.as_str(),
                    "preparing" | "starting" | "running" | "waiting"
                )
            })
            .max_by_key(|(_, (ordinal, _))| *ordinal)
            .map(|(id, _)| id.as_str())
    }

    pub fn apply(&mut self, item: &Value) -> Change {
        match item["kind"].as_str() {
            Some("snapshot") => {
                let projection = &item["projection"];
                self.runs.clear();
                for run in projection["runs"].as_array().into_iter().flatten() {
                    self.set_run(run);
                }
                self.rows = projection["visibleTurnItems"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|entry| row(&entry["item"]))
                    .collect();
                self.loaded = true;
                Change::Reset
            }
            Some("event") => self.apply_event(&item["event"]),
            Some("text-delta") => self.apply_delta(item),
            _ => Change::None,
        }
    }

    fn set_run(&mut self, run: &Value) {
        let id = text(run, "id");
        if !id.is_empty() {
            let ordinal = run["ordinal"].as_i64().unwrap_or(0);
            self.runs.insert(id, (ordinal, text(run, "status")));
        }
    }

    fn apply_event(&mut self, event: &Value) -> Change {
        let payload = &event["payload"];
        match event["type"].as_str() {
            Some("run.created" | "run.updated") => {
                self.set_run(payload);
                if payload["status"] == "rolled_back" {
                    let id = text(payload, "id");
                    self.rows.retain(|r| r.run_id != id);
                    return Change::Reset;
                }
                Change::None
            }
            Some("turn-item.updated") if payload["threadId"] == self.id.as_str() => {
                let Some(new) = row(payload) else {
                    return Change::None;
                };
                if let Some(index) = self.rows.iter().rposition(|r| r.id == new.id) {
                    self.rows[index] = new;
                    return Change::Updated(index);
                }
                // [cheesecake] inherited rows from another thread have smaller positions, so scan from the end
                let index = self
                    .rows
                    .iter()
                    .rposition(|r| r.ordinal <= new.ordinal)
                    .map_or(0, |i| i + 1);
                self.rows.insert(index, new);
                Change::Inserted(index)
            }
            _ => Change::None,
        }
    }

    fn apply_delta(&mut self, item: &Value) -> Change {
        let key = match item["target"].as_str() {
            Some("turn-item") => item["id"].as_str(),
            _ => item["mirrorItemId"].as_str(),
        };
        let message_id = (item["target"] == "message")
            .then(|| item["id"].as_str())
            .flatten();
        let found = self
            .rows
            .iter()
            .rposition(|r| Some(r.id.as_str()) == key || Some(r.message_id.as_str()) == message_id);
        let Some(index) = found else {
            return Change::None;
        };
        let row = &mut self.rows[index];
        // [cheesecake] tool and reasoning rows only show a preview, so deltas are ignored
        if !matches!(row.kind, RowKind::User | RowKind::Assistant) {
            return Change::None;
        }
        let offset = item["offset"].as_u64().unwrap_or(0) as usize;
        let Some(cut) = byte_offset(&row.text, offset) else {
            return Change::Resync;
        };
        row.text.truncate(cut);
        row.text
            .push_str(item["chunk"].as_str().unwrap_or_default());
        if item["done"] == true {
            row.status = "completed".into();
        }
        Change::Updated(index)
    }
}

/// The server counts offsets in UTF-16 units (JavaScript string length).
fn byte_offset(text: &str, utf16: usize) -> Option<usize> {
    let mut seen = 0;
    for (index, ch) in text.char_indices() {
        if seen >= utf16 {
            return (seen == utf16).then_some(index);
        }
        seen += ch.len_utf16();
    }
    (seen == utf16).then_some(text.len())
}

fn first_line(text: &str) -> String {
    text.lines()
        .find(|l| !l.trim().is_empty())
        .unwrap_or_default()
        .chars()
        .take(200)
        .collect()
}

fn capital(word: &str) -> String {
    let mut chars = word.chars();
    chars
        .next()
        .map(|first| first.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

// [cheesecake] unknown types become a plain labelled row
fn row(item: &Value) -> Option<Row> {
    let kind_name = item["type"].as_str().unwrap_or("unknown");
    let title = text(item, "title");
    let mut kind = RowKind::Tool;
    let (label, body) = match kind_name {
        "checkpoint" | "run_interrupt_request" => return None,
        "user_message" => {
            kind = RowKind::User;
            (String::new(), text(item, "text"))
        }
        "assistant_message" => {
            kind = RowKind::Assistant;
            (String::new(), text(item, "text"))
        }
        "reasoning" => ("Thinking".into(), first_line(&text(item, "text"))),
        "command_execution" => ("Command".into(), first_line(&text(item, "input"))),
        "file_change" => (capital(&text(item, "operation")), text(item, "fileName")),
        "file_search" => ("Search".into(), text(item, "pattern")),
        "web_search" => ("Web search".into(), title),
        "dynamic_tool" => {
            let tool = text(item, "toolName");
            // [cheesecake] titles often start with the tool name already
            let detail = title
                .strip_prefix(&tool)
                .unwrap_or(&title)
                .trim()
                .to_string();
            (tool, detail)
        }
        "todo_list" => {
            let steps = item["steps"].as_array().map_or(0, Vec::len);
            ("Plan".into(), format!("{steps} steps"))
        }
        "proposed_plan" => {
            kind = RowKind::Assistant;
            (String::new(), text(item, "markdown"))
        }
        "approval_request" | "user_input_request" | "secret_request" | "link_request"
        | "handoff_request" | "feedback_request" => {
            kind = RowKind::Notice;
            ("Needs you".into(), "Answer this in the main app.".into())
        }
        "error" => {
            kind = RowKind::Error;
            ("Error".into(), text(&item["failure"], "message"))
        }
        "system_notice" => {
            kind = RowKind::Notice;
            ("Notice".into(), text(item, "message"))
        }
        "run_interrupt_result" => ("Stopped".into(), String::new()),
        other => (other.replace('_', " "), title),
    };
    let label = if label.is_empty() && !matches!(kind, RowKind::User | RowKind::Assistant) {
        "Tool".into()
    } else {
        label
    };
    Some(Row {
        id: text(item, "id"),
        message_id: text(item, "messageId"),
        run_id: text(item, "runId"),
        ordinal: item["ordinal"].as_i64().unwrap_or(i64::MAX),
        kind,
        text: body,
        label,
        status: text(item, "status"),
    })
}

#[cfg(test)]
mod tests;
