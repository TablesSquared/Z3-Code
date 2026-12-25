use gpui_kit::component::input::Input;
use gpui_kit::*;

use super::{AppView, button, theme};

impl AppView {
    pub(super) fn pairing_screen(
        &self,
        busy: bool,
        message: Option<String>,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        div().size_full().flex().items_center().justify_center().child(
            div()
                .w(px(420.))
                .flex()
                .flex_col()
                .gap_3()
                .p_6()
                .rounded(px(16.))
                .border_1()
                .border_color(rgba(theme::BORDER))
                .bg(rgb(theme::SURFACE))
                .child(div().text_size(px(17.)).font_weight(FontWeight::SEMIBOLD).child("Pair with a server"))
                .child(div().text_color(rgb(theme::MUTED)).child(
                    "Make a pairing link in the main app or with `t3 auth pairing create`, then paste it here.",
                ))
                .child(Input::new(&self.link))
                .children(message.map(|m| div().text_color(rgb(theme::ERROR)).child(m)))
                .child(
                    button("pair", if busy { "Pairing…" } else { "Pair" })
                        .bg(rgb(theme::PRIMARY))
                        .on_click(cx.listener(|this, _, _, cx| this.pair(cx))),
                ),
        )
    }
}
