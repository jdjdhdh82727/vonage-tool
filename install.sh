#!/usr/bin/env bash
set -Eeuo pipefail

REPO="jdjdhdh82727/vonage-tool"
VERSION="1.0.0"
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

# Termux: install directly into its own bin directory.
if [ -n "${PREFIX:-}" ] && [[ "$PREFIX" == *com.termux* ]]; then
    INSTALL_DIR="$PREFIX/bin"
    USE_SUDO=0
elif [ "$(id -u)" -eq 0 ]; then
    INSTALL_DIR="/usr/local/bin"
    USE_SUDO=0
else
    INSTALL_DIR="/usr/local/bin"
    USE_SUDO=1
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
echo "Installing to $INSTALL_DIR..."
echo

echo "Downloading $ASSET..."

if command -v curl >/dev/null 2>&1; then
    curl -fL --retry 3 "$URL" -o "$TMP_DIR/$ASSET"
elif command -v wget >/dev/null 2>&1; then
    wget -q "$URL" -O "$TMP_DIR/$ASSET"
else
    echo "Error: curl or wget is required."
    exit 1
fi

echo "Extracting archive..."
tar -xzf "$TMP_DIR/$ASSET" -C "$TMP_DIR"

SOURCE="$TMP_DIR/$PLATFORM-$ARCH_NAME/$BINARY_NAME"

if [ ! -f "$SOURCE" ]; then
    echo "Error: executable not found: $SOURCE"
    tar -tzf "$TMP_DIR/$ASSET"
    exit 1
fi

chmod 755 "$SOURCE"
mkdir -p "$INSTALL_DIR"

if [ "$USE_SUDO" -eq 1 ]; then
    if ! command -v sudo >/dev/null 2>&1; then
        echo "Error: sudo is required for this system-wide installation."
        exit 1
    fi
    sudo install -m 755 "$SOURCE" "$INSTALL_DIR/$BINARY_NAME"
else
    install -m 755 "$SOURCE" "$INSTALL_DIR/$BINARY_NAME"
fi

echo
echo "Vonage Tool installed successfully!"
echo "Location: $INSTALL_DIR/$BINARY_NAME"
echo "Run: vonage-tool --help"
