// [cheesecake] serves the built web UI on its own origin, like Electron's t3code://app
use std::{
    borrow::Cow,
    fs,
    path::{Component, Path, PathBuf},
};

use wry::http::{Request, Response, header};

pub const ORIGIN: &str = "http://zenith.localhost";

const POLICY: &str = "default-src 'self'; \
script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com; \
connect-src 'self' blob: http: https: ws: wss:; \
img-src 'self' blob: data: http: https:; media-src 'self' blob: http: https:; \
style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self' blob:; \
frame-src 'self' blob: http: https:; object-src 'self' blob: http: https:; form-action 'self'";

pub fn serve(root: &Path, request: &Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let found = logo(request.uri().path()).or_else(|| page(root, request));
    let (status, mime, body) = match found {
        Some((mime, body)) => (200, mime, body),
        None => (404, "text/plain", b"Not found".to_vec()),
    };
    // [cheesecake] these names carry a hash of their content
    let keep = if status == 200 && request.uri().path().starts_with("/assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CONTENT_SECURITY_POLICY, POLICY)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::CACHE_CONTROL, keep)
        .body(Cow::Owned(body))
        .expect("static headers are valid")
}

// [cheesecake] the shared web build carries T3's icons, this app shows its own
fn logo(path: &str) -> Option<(&'static str, Vec<u8>)> {
    match path {
        "/apple-touch-icon.png" => Some(("image/png", include_bytes!("../icon.png").to_vec())),
        "/favicon.ico" => Some(("image/x-icon", include_bytes!("../icon.ico").to_vec())),
        _ => None,
    }
}

fn page(root: &Path, request: &Request<Vec<u8>>) -> Option<(&'static str, Vec<u8>)> {
    let path = resolve(root, request.uri().path())?;
    let body = fs::read(&path).ok()?;
    Some((mime(&path), body))
}

pub fn text(body: Option<String>) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(if body.is_some() { 200 } else { 404 })
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .body(Cow::Owned(body.unwrap_or_default().into_bytes()))
        .expect("static headers are valid")
}

fn resolve(root: &Path, url_path: &str) -> Option<PathBuf> {
    let decoded = percent_decode(url_path)?;
    let relative = Path::new(decoded.trim_start_matches('/'));
    // [cheesecake] plain names only: no `..`, drive letters or streams
    if decoded.contains([':', '\\', '\0'])
        || !relative
            .components()
            .all(|c| matches!(c, Component::Normal(_)))
    {
        return None;
    }
    let file = root.join(relative);
    if file.is_file() {
        return Some(file);
    }
    relative
        .extension()
        .is_none()
        .then(|| root.join("index.html"))
}

fn percent_decode(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = std::str::from_utf8(bytes.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn mime(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
    {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json",
        "webmanifest" => "application/manifest+json",
        "wasm" => "application/wasm",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "gif" => "image/gif",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        "wav" => "audio/wav",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_stay_inside_the_folder() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        assert_eq!(resolve(root, "/Cargo.toml"), Some(root.join("Cargo.toml")));
        assert_eq!(resolve(root, "/some/route"), Some(root.join("index.html")));
        assert_eq!(resolve(root, "/"), Some(root.join("index.html")));
        for bad in [
            "/../native/Cargo.toml",
            "/%2e%2e/x.js",
            "/C:/Windows/win.ini",
            "/..%5cx",
            "/%",
        ] {
            assert_eq!(resolve(root, bad), None, "{bad}");
        }
        assert_eq!(resolve(root, "/missing.js"), None);
    }
}
