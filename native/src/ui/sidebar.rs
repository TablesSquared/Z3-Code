use std::ops::Range;

use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;

use super::{AppView, Connection, button, theme};
use crate::model::{Shell, ThreadInfo};
use crate::net::Command;

pub(super) enum Entry {
    Project(String),
    Thread(ThreadInfo),
}

pub(super) fn entries(shell: &Shell) -> Vec<Entry> {
    let mut entries = Vec::new();
    for project in &shell.projects {
        entries.push(Entry::Project(project.title.clone()));
        entries.extend(shell.threads_of(&project.id).into_iter().map(Entry::Thread));
    }
    entries
}

impl AppView {
    pub(super) fn sidebar(&self, cx: &mut Context<Self>) -> impl IntoElement {
        // [cheesecake] word and dot, never colour alone
        let (color, status) = match self.connection {
            Connection::Online => (theme::SUCCESS, "Connected".to_string()),
            Connection::Connecting => (theme::WARNING, "Connecting…".to_string()),
            Connection::Offline { retry_in } => (
                theme::ERROR,
                format!("Offline, next try within {retry_in} s"),
            ),
        };
        div()
            .w(px(260.))
            .flex_none()
            .m(px(6.))
            .mr_0()
            .p_2()
            .flex()
            .flex_col()
            .gap_2()
            .rounded(px(20.))
            .border_1()
            .border_color(rgba(theme::BORDER))
            .bg(rgb(theme::SURFACE))
            .child(
                uniform_list(
                    "threads",
                    self.sidebar_rows.len(),
                    cx.processor(|this, range: Range<usize>, _, cx| {
                        range.map(|ix| this.sidebar_row(ix, cx)).collect::<Vec<_>>()
                    }),
                )
                .flex_1(),
            )
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .pl_2()
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap_2()
                            .child(div().size(px(8.)).rounded_full().bg(rgb(color)))
                            .child(
                                div()
                                    .text_size(px(11.))
                                    .text_color(rgb(theme::MUTED))
                                    .child(status),
                            ),
                    )
                    .child(
                        button("sign-out", "Sign out")
                            .text_size(px(11.))
                            .on_click(cx.listener(|this, _, _, _| this.command(Command::SignOut))),
                    ),
            )
    }

    fn sidebar_row(&self, ix: usize, cx: &mut Context<Self>) -> Stateful<Div> {
        let row = div()
            .id(ix)
            .h(px(28.))
            .w_full()
            .px_2()
            .flex()
            .items_center()
            .gap_2()
            .rounded(px(12.));
        match self.sidebar_rows.get(ix) {
            Some(Entry::Project(title)) => row
                .text_size(px(11.))
                .font_weight(FontWeight::SEMIBOLD)
                .text_color(rgb(theme::MUTED))
                .child(div().truncate().child(title.clone())),
            Some(Entry::Thread(thread)) => {
                let selected = self.thread.as_ref().is_some_and(|t| t.id == thread.id);
                let tag = if thread.pending_request {
                    Some(("Needs you", theme::WARNING))
                } else if thread.running {
                    Some(("Working", theme::PRIMARY))
                } else {
                    None
                };
                let id = thread.id.clone();
                row.cursor_pointer()
                    .hover(|s| s.bg(rgba(theme::HOVER)))
                    .when(selected, |s| s.bg(rgba(theme::SELECTED)))
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .truncate()
                            .child(thread.title.clone()),
                    )
                    .children(tag.map(|(word, color)| {
                        div()
                            .flex_none()
                            .text_size(px(11.))
                            .text_color(rgb(color))
                            .child(word)
                    }))
                    .on_click(cx.listener(move |this, _, window, cx| {
                        this.open_thread(id.clone(), window, cx)
                    }))
            }
            None => row,
        }
    }
}
