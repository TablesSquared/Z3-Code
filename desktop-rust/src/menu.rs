// [cheesecake] native right-click menus from the web UI's item list
use muda::{
    CheckMenuItem, ContextMenu, Icon, IconMenuItem, MenuEvent, MenuItem, PredefinedMenuItem,
    Submenu,
    dpi::{LogicalPosition, Position},
};
use serde_json::Value;

/// Blocks until the menu closes; `None` when nothing was chosen.
pub fn show(hwnd: isize, items: &Value, at: &Value) -> Result<Option<String>, String> {
    let menu = Submenu::new("", true);
    fill(&menu, items).map_err(|e| e.to_string())?;
    if menu.items().is_empty() {
        return Ok(None);
    }
    let position = match (at["x"].as_f64(), at["y"].as_f64()) {
        (Some(x), Some(y)) if x >= 0.0 && y >= 0.0 => Some(Position::Logical(
            LogicalPosition::new(x.floor(), y.floor()),
        )),
        _ => None,
    };
    while MenuEvent::receiver().try_recv().is_ok() {}
    // SAFETY: the caller passes the handle of its own live window.
    unsafe { menu.show_context_menu_for_hwnd(hwnd, position) };
    Ok(MenuEvent::receiver()
        .try_recv()
        .ok()
        .map(|event| event.id.0))
}

fn fill(menu: &Submenu, items: &Value) -> muda::Result<()> {
    let mut separated_delete = false;
    let mut section_open = false;
    for item in items.as_array().into_iter().flatten() {
        let (Some(id), Some(label)) = (item["id"].as_str(), item["label"].as_str()) else {
            continue;
        };
        let label = label.replace('&', "&&");
        let destructive = item["destructive"] == true;
        let before = item["separatorBefore"] == true;
        let mut line = before;
        section_open |= before;
        if destructive && !separated_delete && !section_open {
            line = true;
            separated_delete = true;
        }
        if !destructive {
            section_open = false;
        }
        if line && !menu.items().is_empty() {
            menu.append(&PredefinedMenuItem::separator())?;
        }
        let enabled = item["disabled"] != true && item["header"] != true;
        if item["children"].as_array().is_some_and(|c| !c.is_empty()) {
            let child = Submenu::with_id(id, &label, enabled);
            fill(&child, &item["children"])?;
            menu.append(&child)?;
        } else if let Some(checked) = item["checked"].as_bool() {
            menu.append(&CheckMenuItem::with_id(id, &label, enabled, checked, None))?;
        } else if let Some(icon) = item["iconImage"]
            .as_str()
            .and_then(crate::calls::decode_data_url)
            .and_then(|(rgba, w, h)| Icon::from_rgba(rgba, w, h).ok())
        {
            menu.append(&IconMenuItem::with_id(
                id,
                &label,
                enabled,
                Some(icon),
                None,
            ))?;
        } else {
            menu.append(&MenuItem::with_id(id, &label, enabled, None))?;
        }
    }
    Ok(())
}
