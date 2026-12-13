#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BUILD_DIR="${1:-${ROOT_DIR}/desktop/build}"
DIST_ROOT="${2:-${ROOT_DIR}/dist}"
VERSION="${3:-2.0.0}"

PKG_NAME="DeepStudy-${VERSION}-Linux-x86_64"
STAGE_DIR="${DIST_ROOT}/${PKG_NAME}"
BIN_PATH="${BUILD_DIR}/DeepStudy"

if [[ ! -x "${BIN_PATH}" ]]; then
  echo "Error: Binary not found at ${BIN_PATH}. Build desktop first." >&2
  exit 1
fi

rm -rf "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}/lib" "${STAGE_DIR}/plugins" "${STAGE_DIR}/memes"

cp "${BIN_PATH}" "${STAGE_DIR}/DeepStudy"
chmod +x "${STAGE_DIR}/DeepStudy"
cp "${ROOT_DIR}/eng.traineddata" "${STAGE_DIR}/eng.traineddata"
cp "${ROOT_DIR}/desktop/resources/deepstudy.svg" "${STAGE_DIR}/deepstudy.svg"
cp "${ROOT_DIR}/README.md" "${STAGE_DIR}/README.md"

# Detect Qt6 plugins directory cleanly across Void/Ubuntu/aqtinstall
QT_PLUGINS_DIR=""
if [[ -n "${QT_PLUGIN_PATH:-}" && -d "${QT_PLUGIN_PATH}" ]]; then
  QT_PLUGINS_DIR="${QT_PLUGIN_PATH}"
fi
if [[ -z "${QT_PLUGINS_DIR}" && -f "${BUILD_DIR}/CMakeCache.txt" ]]; then
  CMAKE_QT6_DIR="$(grep -m1 '^Qt6_DIR:PATH=' "${BUILD_DIR}/CMakeCache.txt" | cut -d= -f2- || true)"
  if [[ -n "${CMAKE_QT6_DIR}" && -d "${CMAKE_QT6_DIR}/../../../plugins" ]]; then
    QT_PLUGINS_DIR="$(cd "${CMAKE_QT6_DIR}/../../../plugins" && pwd)"
  fi
fi
if [[ -z "${QT_PLUGINS_DIR}" ]]; then
  for tool in qtpaths6 qtpaths qmake6 qmake; do
    if command -v "${tool}" &>/dev/null; then
      QT_PLUGINS_DIR="$("${tool}" -query QT_INSTALL_PLUGINS 2>/dev/null || "${tool}" --query QT_INSTALL_PLUGINS 2>/dev/null || true)"
      [[ -d "${QT_PLUGINS_DIR}" ]] && break || QT_PLUGINS_DIR=""
    fi
  done
fi
if [[ -z "${QT_PLUGINS_DIR}" ]]; then
  for d in /usr/lib64/qt6/plugins /usr/lib/qt6/plugins /usr/lib/x86_64-linux-gnu/qt6/plugins; do
    if [[ -d "${d}" ]]; then
      QT_PLUGINS_DIR="${d}"
      break
    fi
  done
fi

if [[ -n "${QT_PLUGINS_DIR}" ]]; then
  for sub in platforms platformthemes xcbglintegrations wayland-graphics-integration-client imageformats iconengines multimedia tls networkinformation; do
    if [[ -d "${QT_PLUGINS_DIR}/${sub}" ]]; then
      cp -a "${QT_PLUGINS_DIR}/${sub}" "${STAGE_DIR}/plugins/"
    fi
  done
fi

# Collect Qt6, ICU, and Tesseract/Leptonica shared libraries while keeping system core libs external
copy_needed_libs() {
  local target_bin="$1"
  ldd "${target_bin}" 2>/dev/null | awk '/=> \//{print $3}' | sort -u | while read -r libpath; do
    [[ -f "${libpath}" ]] || continue
    local base
    base="$(basename "${libpath}")"
    case "${base}" in
      libQt6*.so*|libicu*.so*|libtesseract*.so*|liblept*.so*|libdouble-conversion*.so*|libb2*.so*|libmd4c*.so*|libpcre2-16*.so*)
        if [[ ! -e "${STAGE_DIR}/lib/${base}" ]]; then
          cp -L "${libpath}" "${STAGE_DIR}/lib/${base}"
        fi
        ;;
    esac
  done
}

copy_needed_libs "${STAGE_DIR}/DeepStudy"
for plug in "${STAGE_DIR}"/plugins/*/*.so; do
  [[ -f "${plug}" ]] && copy_needed_libs "${plug}"
done

if command -v patchelf &>/dev/null; then
  patchelf --set-rpath '$ORIGIN/lib' "${STAGE_DIR}/DeepStudy" || true
  for plug in "${STAGE_DIR}"/plugins/*/*.so; do
    [[ -f "${plug}" ]] && patchelf --set-rpath '$ORIGIN/../../lib' "${plug}" || true
  done
fi

cat > "${STAGE_DIR}/qt.conf" << 'EOF'
[Paths]
Plugins = plugins
EOF

cat > "${STAGE_DIR}/DeepStudy.sh" << 'EOF'
#!/usr/bin/env bash
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export LD_LIBRARY_PATH="${HERE}/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export QT_PLUGIN_PATH="${HERE}/plugins"
export TESSDATA_PREFIX="${HERE}"
exec "${HERE}/DeepStudy" "$@"
EOF
chmod +x "${STAGE_DIR}/DeepStudy.sh"

mkdir -p "${DIST_ROOT}"
tar -C "${DIST_ROOT}" -czf "${DIST_ROOT}/${PKG_NAME}.tar.gz" "${PKG_NAME}"
echo "Packaged Linux archive: ${DIST_ROOT}/${PKG_NAME}.tar.gz"
