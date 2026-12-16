#!/usr/bin/env bash
set -Eeuo pipefail

REPO="jdjdhdh82727/vonage-tool"
VERSION="1.0.0"
BINARY="vonage-tool"

OS="$(uname -s)"
ARCH="$(uname -m)"

case "$OS" in
    Linux) PLATFORM="linux" ;;
    Darwin) PLATFORM="darwin" ;;
    *) echo "Unsupported OS: $OS"; exit 1 ;;
esac

case "$ARCH" in
    aarch64|arm64) ARCH_NAME="arm64" ;;
    x86_64|amd64) ARCH_NAME="x86_64" ;;
    *) echo "Unsupported architecture: $ARCH"; exit 1 ;;
esac

# Choose installation directory
if [ -n "${PREFIX:-}" ]; then
    INSTALL_DIR="$PREFIX/bin"
elif [ "$(id -u)" -eq 0 ]; then
    INSTALL_DIR="/usr/local/bin"
elif command -v sudo >/dev/null 2>&1; then
    INSTALL_DIR="/usr/local/bin"
else
    INSTALL_DIR="$HOME/.local/bin"
fi

ASSET="vonage-tool-${VERSION}-${PLATFORM}-${ARCH_NAME}.tar.gz"
URL="https://github.com/${REPO}/releases/download/v${VERSION}/${ASSET}"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "================================"
echo "       Vonage Tool Installer"
echo "================================"
echo "Version: $VERSION"
echo "Platform: $PLATFORM-$ARCH_NAME"
echo "Install directory: $INSTALL_DIR"
echo

echo "Downloading $ASSET..."

if command -v curl >/dev/null 2>&1; then
    curl -fL --retry 3 "$URL" -o "$TMP_DIR/$ASSET"
elif command -v wget >/dev/null 2>&1; then
    wget -q --show-progress "$URL" -O "$TMP_DIR/$ASSET"
else
    echo "Error: Install curl or wget."
    exit 1
fi

echo "Extracting archive..."
tar -xzf "$TMP_DIR/$ASSET" -C "$TMP_DIR"

SOURCE="$TMP_DIR/$PLATFORM-$ARCH_NAME/$BINARY"

if [ ! -f "$SOURCE" ]; then
    echo "Error: Executable not found: $SOURCE"
    exit 1
fi

chmod +x "$SOURCE"

echo "Installing to $INSTALL_DIR..."
mkdir -p "$INSTALL_DIR"

if [ -w "$INSTALL_DIR" ]; then
    install -m 755 "$SOURCE" "$INSTALL_DIR/$BINARY"
elif command -v sudo >/dev/null 2>&1; then
    sudo install -m 755 "$SOURCE" "$INSTALL_DIR/$BINARY"
else
    echo "Error: No permission to write to $INSTALL_DIR."
    exit 1
fi

echo
echo "Vonage Tool installed successfully!"
echo "Location: $INSTALL_DIR/$BINARY"

case ":$PATH:" in
    *":$INSTALL_DIR:"*) ;;
    *)
        echo "Add this to PATH:"
        echo "export PATH=\"$INSTALL_DIR:\$PATH\""
        ;;
esac

echo
"$INSTALL_DIR/$BINARY" --version
echo "Run: vonage-tool --help"
