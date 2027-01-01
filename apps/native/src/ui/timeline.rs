use gpui_kit::component::scroll::ScrollableElement;
use gpui_kit::component::text::TextView;
use gpui_kit::*;

use super::{AppView, theme};
use crate::model::{Row, RowKind};

pub(super) const COLUMN: f32 = 736.;

impl AppView {
    pub(super) fn timeline(&self, cx: &mut Context<Self>) -> AnyElement {
        let empty = match &self.thread {
            None => Some("Choose a thread"),
            Some(thread) if !thread.loaded => Some("Loading…"),
            Some(thread) if thread.rows.is_empty() => Some("No messages yet"),
            Some(_) => None,
        };
        if let Some(text) = empty {
            return div()
                .flex_1()
                .flex()
                .items_center()
                .justify_center()
                .text_color(rgb(theme::MUTED))
                .child(text)
                .into_any_element();
        }
        div()
            .flex_1()
            .min_h_0()
            .relative()
            .child(
                list(
                    self.list.clone(),
                    cx.processor(|this, ix, _, _| this.timeline_row(ix)),
                )
                .size_full(),
            )
            .vertical_scrollbar(&self.list)
            .into_any_element()
    }

    fn timeline_row(&self, ix: usize) -> AnyElement {
        let Some(row) = self.thread.as_ref().and_then(|t| t.rows.get(ix)) else {
            return div().into_any_element();
        };
        let content = match row.kind {
            RowKind::User => div().flex().justify_end().py_2().child(
                div()
                    .max_w(px(COLUMN * 0.8))
                    .px_3()
                    .py_2()
                    .rounded(px(16.))
                    .bg(rgb(theme::MESSAGE))
                    .child(markdown(row)),
            ),
            RowKind::Assistant => div().py_2().child(markdown(row)),
            _ => activity(row),
        };
        div()
            .w_full()
            .flex()
            .justify_center()
            .px_4()
            .child(content.w_full().max_w(px(COLUMN)))
            .into_any_element()
    }
}

fn markdown(row: &Row) -> TextView {
    let id = SharedString::from(row.id.clone());
    TextView::markdown(id, row.text.clone()).selectable(true)
}

/// Tool calls, notices and unknown items: one compact line.
fn activity(row: &Row) -> Div {
    // [cheesecake] a "Stopped" row needs no second "stopped"
    let status = if row.label == "Stopped" {
        ""
    } else {
        row.status.as_str()
    };
    let (word, color) = match status {
        "pending" | "running" | "waiting" => ("running", theme::PRIMARY),
        "failed" => ("failed", theme::ERROR),
        "interrupted" | "cancelled" => ("stopped", theme::WARNING),
        _ => ("", theme::MUTED),
    };
    let label_color = match row.kind {
        RowKind::Error => theme::ERROR,
        RowKind::Notice => theme::WARNING,
        _ => theme::FOREGROUND,
    };
    div()
        .h(px(24.))
        .flex()
        .items_center()
        .gap_2()
        .text_size(px(12.))
        .child(
            div()
                .flex_none()
                .text_color(rgb(label_color))
                .child(row.label.clone()),
        )
        .child(
            div()
                .flex_1()
                .min_w_0()
                .truncate()
                .text_color(rgb(theme::MUTED))
                .child(row.text.clone()),
        )
        .child(div().flex_none().text_color(rgb(color)).child(word))
}
