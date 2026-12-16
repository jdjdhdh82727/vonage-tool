#!/usr/bin/env bash
set -Eeuo pipefail

REPO="jdjdhdh82727/vonage-tool"
VERSION="1.0.0"
INSTALL_DIR="${PREFIX:-$HOME/.local}/bin"
BINARY_NAME="vonage-tool"

OS="$(uname -s)"
ARCH="$(uname -m)"

case "$OS" in
    Linux) PLATFORM="linux" ;;
    Darwin) PLATFORM="darwin" ;;
    *)
        echo "Unsupported OS: $OS"
        exit 1
        ;;
esac

case "$ARCH" in
    aarch64|arm64) ARCH_NAME="arm64" ;;
    x86_64|amd64) ARCH_NAME="x86_64" ;;
    *)
        echo "Unsupported architecture: $ARCH"
        exit 1
        ;;
esac

ASSET="vonage-tool-${VERSION}-${PLATFORM}-${ARCH_NAME}.tar.gz"
URL="https://github.com/${REPO}/releases/download/v${VERSION}/${ASSET}"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "================================"
echo "       Vonage Tool Installer"
echo "================================"
echo "Version: $VERSION"
echo "Platform: $PLATFORM-$ARCH_NAME"
echo

echo "Downloading $ASSET..."

if command -v curl >/dev/null 2>&1; then
    curl -fL --retry 3 "$URL" -o "$TMP_DIR/$ASSET"
elif command -v wget >/dev/null 2>&1; then
    wget -q --show-progress "$URL" -O "$TMP_DIR/$ASSET"
else
    echo "Error: curl or wget is required."
    exit 1
fi

echo "Extracting archive..."
tar -xzf "$TMP_DIR/$ASSET" -C "$TMP_DIR"

BINARY="$TMP_DIR/$PLATFORM-$ARCH_NAME/$BINARY_NAME"

if [ ! -f "$BINARY" ]; then
    echo "Error: Binary not found: $BINARY"
    exit 1
fi

chmod +x "$BINARY"

echo "Installing to $INSTALL_DIR..."

if [ "$(id -u)" -eq 0 ]; then
    install -m 755 "$BINARY" "$INSTALL_DIR/$BINARY_NAME"
else
    if ! command -v sudo >/dev/null 2>&1; then
        echo "Error: sudo is required to install into $INSTALL_DIR."
        exit 1
    fi
    sudo install -m 755 "$BINARY" "$INSTALL_DIR/$BINARY_NAME"
fi

echo
echo "Vonage Tool installed successfully!"
echo "Executable: $INSTALL_DIR/$BINARY_NAME"
echo

"$INSTALL_DIR/$BINARY_NAME" --version

echo
echo "Run: vonage-tool --help"
