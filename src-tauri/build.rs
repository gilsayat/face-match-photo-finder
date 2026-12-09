fn main() {
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!("cargo:rerun-if-changed=icons/icon.png");

    let windows = tauri_build::WindowsAttributes::new().window_icon_path("icons/icon.ico");
    if let Err(error) = tauri_build::try_build(
        tauri_build::Attributes::new().windows_attributes(windows),
    ) {
        panic!("failed to run tauri-build: {error}");
    }
}
