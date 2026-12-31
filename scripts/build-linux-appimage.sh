#!/usr/bin/env bash
set -euo pipefail

DEB_PATH="${1:-}"
OUT_APPIMAGE="${2:-target/release/bundle/appimage/yandex-music-genesis-linux-x86_64.AppImage}"
ARCH="${ARCH:-x86_64}"

case "${ARCH}" in
  x86_64|amd64)
    TOOL_ARCH="x86_64"
    ;;
  aarch64|arm64)
    TOOL_ARCH="aarch64"
    ;;
  *)
    echo "Unsupported ARCH: ${ARCH}" >&2
    exit 1
    ;;
esac

if [[ -z "${DEB_PATH}" ]]; then
  DEB_PATH="$(find target/release/bundle/deb -type f -name '*.deb' 2>/dev/null | sort | head -n 1 || true)"
fi

if [[ -z "${DEB_PATH}" || ! -f "${DEB_PATH}" ]]; then
  echo "Debian package (.deb) not found: ${DEB_PATH:-<empty>}" >&2
  exit 1
fi

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "${WORK_DIR}"' EXIT

APPDIR="${WORK_DIR}/AppDir"
mkdir -p "${APPDIR}"

echo "Extracting ${DEB_PATH} into ${APPDIR}..."
dpkg-deb -x "${DEB_PATH}" "${APPDIR}"

# Sanity check: ensure WebKitGTK / JavaScriptCore libraries are NOT bundled
if find "${APPDIR}" -type f \( -name 'libwebkit2gtk*.so*' -o -name 'libjavascriptcoregtk*.so*' \) | grep -q .; then
  echo "Error: found bundled WebKitGTK or JavaScriptCore library inside AppDir!" >&2
  find "${APPDIR}" -type f \( -name 'libwebkit2gtk*.so*' -o -name 'libjavascriptcoregtk*.so*' \) >&2
  exit 1
fi

BIN_PATH="$(find "${APPDIR}/usr/bin" -maxdepth 1 -type f -executable 2>/dev/null | sort | head -n 1 || true)"
if [[ -z "${BIN_PATH}" ]]; then
  BIN_PATH="$(find "${APPDIR}/usr/bin" -maxdepth 1 -type f 2>/dev/null | sort | head -n 1 || true)"
fi
if [[ -z "${BIN_PATH}" ]]; then
  echo "Application binary not found in ${APPDIR}/usr/bin" >&2
  exit 1
fi
chmod +x "${BIN_PATH}"
BIN_NAME="$(basename "${BIN_PATH}")"

DESKTOP_FILE="$(find "${APPDIR}/usr/share/applications" -maxdepth 1 -type f -name '*.desktop' 2>/dev/null | sort | head -n 1 || true)"
if [[ -z "${DESKTOP_FILE}" ]]; then
  echo "Desktop file not found in ${APPDIR}/usr/share/applications" >&2
  exit 1
fi
cp -f "${DESKTOP_FILE}" "${APPDIR}/$(basename "${DESKTOP_FILE}")"

ICON_NAME="$(grep -m1 '^Icon=' "${DESKTOP_FILE}" | cut -d'=' -f2- | tr -d '\r' || true)"
if [[ -z "${ICON_NAME}" ]]; then
  ICON_NAME="${BIN_NAME}"
fi

ICON_FILE=""
for size in 256x256 128x128 512x512 64x64 48x48 32x32; do
  CAND="$(find "${APPDIR}/usr/share/icons/hicolor/${size}" -type f -name '*.png' 2>/dev/null | sort | head -n 1 || true)"
  if [[ -n "${CAND}" ]]; then
    ICON_FILE="${CAND}"
    break
  fi
done
if [[ -z "${ICON_FILE}" ]]; then
  ICON_FILE="$(find "${APPDIR}/usr/share/icons/hicolor" -type f -name '*.png' 2>/dev/null | sort | head -n 1 || true)"
fi
if [[ -z "${ICON_FILE}" ]]; then
  echo "PNG icon not found in ${APPDIR}/usr/share/icons/hicolor" >&2
  exit 1
fi

cp -f "${ICON_FILE}" "${APPDIR}/${ICON_NAME}.png"
cp -f "${ICON_FILE}" "${APPDIR}/.DirIcon"

# Intentionally do NOT set LD_LIBRARY_PATH so the host system's WebKitGTK / GTK / GStreamer are used.
cat > "${APPDIR}/AppRun" <<EOF
#!/bin/sh
set -e
HERE="\$(dirname "\$(readlink -f "\$0")")"
export APPDIR="\$HERE"
export PATH="\$HERE/usr/bin:\${PATH}"
export XDG_DATA_DIRS="\$HERE/usr/share:\${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
exec "\$HERE/usr/bin/${BIN_NAME}" "\$@"
EOF
chmod +x "${APPDIR}/AppRun"

APPIMAGETOOL_BIN="${APPIMAGETOOL:-}"
if [[ -z "${APPIMAGETOOL_BIN}" ]]; then
  if command -v appimagetool >/dev/null 2>&1; then
    APPIMAGETOOL_BIN="$(command -v appimagetool)"
  else
    APPIMAGETOOL_BIN="/tmp/appimagetool-${TOOL_ARCH}.AppImage"
    if [[ ! -x "${APPIMAGETOOL_BIN}" ]]; then
      TOOL_URL="https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${TOOL_ARCH}.AppImage"
      echo "Downloading appimagetool from ${TOOL_URL}..."
      curl -fSL "${TOOL_URL}" -o "${APPIMAGETOOL_BIN}"
      chmod +x "${APPIMAGETOOL_BIN}"
    fi
  fi
fi

mkdir -p "$(dirname "${OUT_APPIMAGE}")"

echo "Building lightweight AppImage -> ${OUT_APPIMAGE}..."
ARCH="${TOOL_ARCH}" APPIMAGE_EXTRACT_AND_RUN=1 "${APPIMAGETOOL_BIN}" --no-appstream "${APPDIR}" "${OUT_APPIMAGE}"
chmod +x "${OUT_APPIMAGE}"

echo "Built lightweight AppImage: ${OUT_APPIMAGE} ($(du -h "${OUT_APPIMAGE}" | awk '{print $1}'))"
