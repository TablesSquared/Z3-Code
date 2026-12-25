//! Dark colours taken from the web app (apps/web/src/index.css).

use gpui_kit::component::{Theme, ThemeMode};
use gpui_kit::*;

pub const BACKGROUND: u32 = 0x000000;
pub const SURFACE: u32 = 0x111111;
pub const MESSAGE: u32 = 0x1d1d1d;
pub const FOREGROUND: u32 = 0xf5f5f5;
pub const MUTED: u32 = 0xa3a3a3;
pub const PRIMARY: u32 = 0x346bf1;
pub const SUCCESS: u32 = 0x34d399;
pub const WARNING: u32 = 0xfbbf24;
pub const ERROR: u32 = 0xf87171;
// [cheesecake] translucent ones are RRGGBBAA
pub const BORDER: u32 = 0xffffff14;
pub const HOVER: u32 = 0xffffff0a;
pub const SELECTED: u32 = 0xffffff17;

pub fn apply(window: &mut Window, cx: &mut App) {
    Theme::change(ThemeMode::Dark, Some(window), cx);
    Theme::update(cx, |theme| {
        theme.font_family = "Segoe UI".into();
        theme.font_size = px(13.);
        theme.mono_font_family = "Consolas".into();
        theme.radius = px(8.);
        theme.radius_lg = px(16.);
        let colors = &mut theme.colors;
        colors.background = rgb(BACKGROUND).into();
        colors.foreground = rgb(FOREGROUND).into();
        colors.muted_foreground = rgb(MUTED).into();
        colors.border = rgba(BORDER).into();
        colors.popover = rgb(SURFACE).into();
        colors.primary = rgb(PRIMARY).into();
        colors.ring = rgb(PRIMARY).into();
        colors.table_head_foreground = rgb(MUTED).into();
        colors.caret = rgb(FOREGROUND).into();
    });
}
