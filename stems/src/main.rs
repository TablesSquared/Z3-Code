mod audio;
mod live;
mod mixer;
mod model;
mod quiet;

use live::Word;
use std::{
    env,
    io::{BufRead, Write},
    os::windows::process::CommandExt,
    path::PathBuf,
    process::Command,
    sync::mpsc::channel,
    thread,
};
use windows::{
    Win32::{
        Foundation::{HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0},
        System::Threading::*,
    },
    core::w,
};

const HELP: &str = "zenith-stems: turn drums, bass, other and vocals of one app up and down, live.

  zenith-stems run [--app NAME|PID] [--levels D B O V] [--device N]
      then type: drums 0 | bass 50 | other 100 | vocals 0 | levels D B O V
                 playing 0|1 | app NAME|PID | parts 0|1 | quit
      with parts 1 it prints \"parts DBOV\" about 30 times a second: how loud
      each stem is before its slider, from 0 to z
  zenith-stems file IN OUT D B O V   raw 32-bit float, 44.1 kHz, stereo
  zenith-stems restore               stop a running mixer and put the volume back

Levels are percent, 0 to 200. The default app is Spotify.";

const STEMS: [&str; 4] = ["drums", "bass", "other", "vocals"];

/// Prints a line; a reader that went away is no reason to stop.
pub fn say(line: &str) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{line}").and_then(|()| out.flush());
}

fn level(text: Option<&str>) -> Option<f32> {
    text?.trim_end_matches('%').parse::<f32>().ok().filter(|v| v.is_finite()).map(|v| (v / 100.0).clamp(0.0, 2.0))
}

fn levels<'a>(mut from: impl Iterator<Item = &'a str>) -> Option<[f32; 4]> {
    Some([level(from.next())?, level(from.next())?, level(from.next())?, level(from.next())?])
}

fn word(line: &str) -> Option<Word> {
    // [cheesecake] .NET may put a byte order mark in front of the first line
    let line = line.trim_start_matches('\u{feff}');
    let (name, rest) = line.trim().split_once(' ').unwrap_or((line.trim(), ""));
    Some(match name {
        "app" => Word::App(rest.trim().into()),
        "levels" => Word::Levels(levels(rest.split_whitespace())?),
        "playing" => Word::Playing(rest.trim() != "0"),
        "parts" => Word::Parts(rest.trim() == "1"),
        "quit" => Word::Quit,
        _ => Word::Level(STEMS.iter().position(|s| *s == name)?, level(Some(rest.trim()))?),
    })
}

/// One mixer at a time: asks a running one to stop and waits for it. Gives the event that will ask this one.
fn take_over() -> Option<HANDLE> {
    unsafe {
        let asked = CreateEventW(None, false, false, w!("Local\\zenith-stems-stop")).ok()?;
        let one = CreateMutexW(None, false, w!("Local\\zenith-stems")).ok()?;
        let free = |ms| matches!(WaitForSingleObject(one, ms), WAIT_OBJECT_0 | WAIT_ABANDONED);
        if !free(0) {
            SetEvent(asked).ok()?;
            if !free(4000) {
                return None;
            }
        }
        ResetEvent(asked).ok()?;
        Some(asked)
    }
}

fn main() {
    let home = env::var_os("ZENITH_STEMS_HOME")
        .map(PathBuf::from)
        .or_else(|| env::current_exe().ok()?.parent().map(Into::into))
        .unwrap_or_default();
    let args: Vec<String> = env::args().skip(1).collect();
    let after = |flag: &str| args.iter().position(|a| a == flag).map(|at| args[at + 1..].iter().map(String::as_str));
    let device = after("--device").and_then(|mut a| a.next()?.parse().ok()).unwrap_or(0);
    let volume = home.join("volume.txt");
    audio::start_com();

    match args.first().map(String::as_str) {
        Some("run") => {
            let Some(asked) = take_over() else {
                return say("state error Another stem mixer does not stop.");
            };
            quiet::restore(&volume);
            // [cheesecake] puts the volume back even when this process is killed
            if let Ok(me) = env::current_exe() {
                let _ = Command::new(me)
                    .args(["guard", &std::process::id().to_string()])
                    .stdin(std::process::Stdio::null())
                    .stdout(std::process::Stdio::null())
                    .stderr(std::process::Stdio::null())
                    .creation_flags((DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP).0)
                    .spawn();
            }
            let app = after("--app").and_then(|mut a| a.next()).unwrap_or("spotify").to_owned();
            let start = after("--levels").and_then(levels).unwrap_or([1.0; 4]);
            let (tell, words) = channel();
            let leave = tell.clone();
            let asked = asked.0 as usize;
            thread::spawn(move || unsafe {
                WaitForSingleObject(HANDLE(asked as _), INFINITE);
                let _ = leave.send(Word::Quit);
            });
            thread::spawn(move || {
                for line in std::io::stdin().lock().lines() {
                    let Ok(line) = line else { break };
                    if let Some(word) = word(&line) {
                        let _ = tell.send(word);
                    }
                }
            });
            live::run(&home, device, Some(app), start, words);
        }
        Some("guard") => {
            let Some(id) = args.get(1).and_then(|a| a.parse().ok()) else { return };
            unsafe {
                if let Ok(engine) = OpenProcess(PROCESS_SYNCHRONIZE, false, id) {
                    WaitForSingleObject(engine, INFINITE);
                }
            }
            quiet::restore(&volume);
        }
        Some("restore") => {
            take_over();
            quiet::restore(&volume);
        }
        Some("file") => {
            let Some(at) = levels(args.iter().skip(3).map(String::as_str)) else { return say(HELP) };
            if let Err(e) = live::file(&home, device, &args[1], &args[2], at) {
                say(&format!("error {e}"));
                std::process::exit(1);
            }
        }
        _ => say(HELP),
    }
}
