fn main() {
    println!("cargo:rerun-if-changed=icon.ico");
    winresource::WindowsResource::new()
        .set_icon("icon.ico")
        .set("ProductName", "Z3 Code")
        .set("FileDescription", "Z3 Code")
        .compile()
        .expect("the Windows SDK compiles the icon");
}
