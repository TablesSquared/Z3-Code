#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod auth;
mod model;
mod net;
mod protocol;
mod ui;

fn main() {
    ui::run();
}
