use serde_json::{Value, json};

use super::*;
use crate::protocol::{ServerFrame, decode};

/// Frames recorded from a real server running the Replay (dev) "showcase" model.
const FRAMES: &str = include_str!("../../fixtures/showcase.jsonl");

fn values(request: &str) -> Vec<Value> {
    FRAMES
        .lines()
        .flat_map(decode)
        .filter_map(|frame| match frame {
            ServerFrame::Chunk { request_id, values } if request_id == request => Some(values),
            _ => None,
        })
        .flatten()
        .collect()
}

#[test]
fn recorded_shell_lists_the_project_and_thread() {
    let mut shell = Shell::default();
    values("1").iter().for_each(|item| shell.apply(item));
    assert!(!shell.projects.is_empty());
    let count: usize = shell
        .projects
        .iter()
        .map(|p| shell.threads_of(&p.id).len())
        .sum();
    assert_eq!(count, 1);
}

#[test]
fn recorded_thread_builds_the_timeline() {
    let items = values("3");
    let id = items
        .iter()
        .find_map(|i| i["projection"]["thread"]["id"].as_str())
        .expect("snapshot");
    let mut thread = Thread::new(id.to_string());
    for item in &items {
        assert_ne!(thread.apply(item), Change::Resync);
    }
    assert!(thread.rows.iter().any(|r| r.kind == RowKind::User));
    assert!(
        thread
            .rows
            .iter()
            .any(|r| r.kind == RowKind::Assistant && !r.text.is_empty())
    );
    assert!(thread.rows.iter().any(|r| r.kind == RowKind::Tool));
    assert!(thread.active_run().is_none(), "the recorded run finished");
}

fn delta(offset: u64, chunk: &str) -> Value {
    json!({"kind": "text-delta", "target": "turn-item", "id": "a", "offset": offset, "chunk": chunk})
}

#[test]
fn deltas_use_utf16_offsets() {
    let mut thread = Thread::new("t".into());
    thread.apply(
        &json!({"kind": "snapshot", "projection": {"visibleTurnItems": [
            {"item": {"id": "a", "type": "assistant_message", "ordinal": 1, "text": "hi 😀"}}
        ]}}),
    );
    assert_eq!(thread.apply(&delta(5, "!")), Change::Updated(0));
    assert_eq!(thread.rows[0].text, "hi 😀!");
    assert_eq!(
        thread.apply(&delta(4, "x")),
        Change::Resync,
        "inside the emoji"
    );
    assert_eq!(thread.apply(&delta(99, "x")), Change::Resync, "gap");
}

#[test]
fn unknown_and_broken_input_is_survivable() {
    let mut thread = Thread::new("t".into());
    thread.apply(
        &json!({"kind": "snapshot", "projection": {"visibleTurnItems": [
            {"item": {"id": "z", "type": "brand_new_thing", "title": "Something"}},
            {"item": 7}
        ]}}),
    );
    assert_eq!(thread.rows[0].label, "brand new thing");
    assert_eq!(
        thread.apply(&json!({"kind": "from the future"})),
        Change::None
    );
    Shell::default().apply(&json!([1, 2]));
    assert!(decode("not json").is_empty());
    assert_eq!(decode(r#"{"_tag":"Pong"}"#), vec![ServerFrame::Other]);
}

#[test]
fn archived_and_subagent_threads_stay_hidden() {
    let mut shell = Shell::default();
    let thread = |id: &str, relation: &str| {
        json!({"kind": "thread.updated", "location": "active",
            "thread": {"id": id, "projectId": "p", "lineage": {"relationshipToParent": relation}}})
    };
    shell.apply(&thread("a", "root"));
    shell.apply(&thread("b", "subagent"));
    assert_eq!(shell.threads_of("p").len(), 1);
    shell
        .apply(&json!({"kind": "thread.patched", "threadId": "a", "patch": {"status": "running"}}));
    assert!(shell.threads_of("p")[0].running);
    let mut archived = thread("a", "root");
    archived["location"] = "archive".into();
    shell.apply(&archived);
    assert!(shell.threads_of("p").is_empty());
}

#[test]
fn metadata_snapshot_keeps_the_threads() {
    let mut shell = Shell::default();
    let project = json!({"id": "p", "title": "P"});
    shell.apply(&json!({"kind": "snapshot", "snapshot": {
        "projects": [project], "threads": [{"id": "a", "projectId": "p"}]}}));
    shell.apply(
        &json!({"kind": "snapshot", "resolvedRepositoryIdentityRoots": ["r"],
        "snapshot": {"projects": [project], "threads": []}}),
    );
    assert_eq!(shell.threads_of("p").len(), 1);
}
