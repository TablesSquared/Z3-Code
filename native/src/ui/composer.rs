use gpui_kit::component::input::Textarea;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;

use super::timeline::COLUMN;
use super::{AppView, button, theme};

impl AppView {
    pub(super) fn conversation(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let info = self.thread.as_ref().and_then(|t| self.shell.thread(&t.id));
        let title = info.as_ref().map(|i| i.title.clone()).unwrap_or_default();
        let pending = info.as_ref().is_some_and(|i| i.pending_request);
        let running = self
            .thread
            .as_ref()
            .is_some_and(|t| t.active_run().is_some());

        let banner = |text: String, color: u32| {
            div()
                .w_full()
                .max_w(px(COLUMN))
                .px_3()
                .text_color(rgb(color))
                .child(text)
        };
        div()
            .flex_1()
            .min_w_0()
            .flex()
            .flex_col()
            .child(
                div()
                    .h(px(40.))
                    .flex_none()
                    .px_4()
                    .flex()
                    .items_center()
                    .border_b_1()
                    .border_color(rgba(theme::BORDER))
                    .font_weight(FontWeight::SEMIBOLD)
                    .child(div().truncate().child(title)),
            )
            .child(self.timeline(cx))
            .when(self.thread.is_some(), |column| {
                column.child(
                    div()
                        .flex()
                        .flex_col()
                        .items_center()
                        .gap_1()
                        .p(px(6.))
                        .children(pending.then(|| {
                            banner(
                                "Waiting for approval or input: answer this in the main app."
                                    .into(),
                                theme::WARNING,
                            )
                        }))
                        .children(self.notice.clone().map(|n| banner(n, theme::ERROR)))
                        .child(
                            div()
                                .w_full()
                                .max_w(px(COLUMN))
                                .flex()
                                .items_end()
                                .gap_2()
                                .p_2()
                                .rounded(px(16.))
                                .border_1()
                                .border_color(rgba(theme::BORDER))
                                .bg(rgb(theme::SURFACE))
                                .child(
                                    div()
                                        .flex_1()
                                        .min_w_0()
                                        .child(Textarea::new(&self.composer).appearance(false)),
                                )
                                .children(running.then(|| {
                                    button("stop", "Stop")
                                        .border_1()
                                        .border_color(rgba(theme::BORDER))
                                        .on_click(cx.listener(|this, _, _, _| this.stop()))
                                }))
                                .child(
                                    button(
                                        "send",
                                        if self.sending.is_some() {
                                            "Sending…"
                                        } else {
                                            "Send"
                                        },
                                    )
                                    .bg(rgb(theme::PRIMARY))
                                    .on_click(cx.listener(|this, _, _, cx| this.send(cx))),
                                ),
                        ),
                )
            })
    }
}
