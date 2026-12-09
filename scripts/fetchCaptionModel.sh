#!/usr/bin/env bash
# Downloads the files the Captions feature runs offline into extension/vendor/vosk/:
# vosk-browser (Kaldi speech recognition in WebAssembly, Apache-2.0) and the small
# Vosk models for English, Japanese, Spanish, Portuguese, Swedish and Chinese
# (Apache-2.0; Swedish is Rhasspy's, about 290 MB, the others 30-50 MB), repacked
# from zip to the .tar.gz vosk-browser reads. The models are not committed (too
# large for GitHub): run this once after cloning. The patched vosk-browser files
# are committed. Files already present are skipped.
# See Specs/20261208113748-local-whisper-captions/.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
V="$ROOT/extension/vendor/vosk"
VOSK_BROWSER_VERSION="0.0.8"
MODELS=(
  "vosk-model-small-en-us-0.15 30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498"
  "vosk-model-small-ja-0.22 efa092d280153a77615e9e0c7d7283e93e600de3d19d3bec686c57ef19d52eac"
  "vosk-model-small-es-0.42 09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f"
  "vosk-model-small-pt-0.3 6e1ce909032e1afa7a88e68a3d628ecafff302bdf195befab308826c395e93b7"
  "vosk-model-small-sv-rhasspy-0.15 5b54f2ca8cacf9766588d05f6c8ca7e8921f054f050726e29d3516e78aefe054"
  "vosk-model-small-cn-0.22 3af8b0e7e0f835ae9d414ce5df580237a3cfb08d586c9fbbb0f7ff29ad5b14ba"
)
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$V/models"

if [ ! -s "$V/vosk.js" ] || [ ! -s "$V/voskWorker.js" ]; then
  echo "Downloading vosk-browser $VOSK_BROWSER_VERSION"
  curl -fL --retry 3 -o "$WORK/vosk.tgz" \
    "https://registry.npmjs.org/vosk-browser/-/vosk-browser-$VOSK_BROWSER_VERSION.tgz"
  tar xzf "$WORK/vosk.tgz" -C "$WORK"
  # vosk.js carries its worker as base64 and starts it from a blob: URL, which
  # extension pages may not run. The worker becomes a file of its own, and two
  # things in it change: embind's new Function (blocked without 'unsafe-eval')
  # becomes a plain wrapper, and the model is kept in memory instead of being
  # copied into IndexedDB.
  python3 - "$WORK/package/dist/vosk.js" "$V" <<'PY'
import base64, re, sys
source, out = sys.argv[1], sys.argv[2]
s = open(source).read()
m = re.search(r"var WorkerFactory = createBase64WorkerFactory\('([^']+)'[^;]*;", s)
worker = base64.b64decode(m.group(1)).decode()
def patch(text, old, new):
    assert text.count(old) == 1, old
    return text.replace(old, new)
worker = patch(worker,
    'return new Function("body","return function "+name+"() {\\n"+\'    "use strict";\'+"    return body.apply(this, arguments);\\n"+"};\\n")(body)',
    'return function(){return body.apply(this,arguments)}')
worker = patch(worker, "this.Vosk.FS.mount(this.Vosk.IDBFS, {}, storagePath);", "")
# embind also builds its call wrappers with new Function; these closures do the
# same work (emscripten's own no-eval versions are like them).
def replace_function(text, start, end, new):
    i = text.index(start)
    j = text.index(end, i) + len(end)
    assert text.count(start) == 1
    return text[:i] + new + text[j:]
worker = replace_function(worker, "function craftInvokerFunction(", "return invokerFunction}",
    "function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){"
    "var argCount=argTypes.length;if(argCount<2){throwBindingError(\"argTypes array size mismatch!\")}"
    "var isClassMethodFunc=argTypes[1]!==null&&classType!==null;var needsDestructorStack=false;"
    "for(var i=1;i<argTypes.length;++i){if(argTypes[i]!==null&&argTypes[i].destructorFunction===undefined){needsDestructorStack=true;break}}"
    "var returns=argTypes[0].name!==\"void\";var expected=argCount-2;"
    "return function(){if(arguments.length!==expected){throwBindingError(\"function \"+humanName+\" called with \"+arguments.length+\" arguments, expected \"+expected+\" args!\")}"
    "var destructors=needsDestructorStack?[]:null;var wired=[cppTargetFunc];var thisWired;"
    "if(isClassMethodFunc){thisWired=argTypes[1].toWireType(destructors,this);wired.push(thisWired)}"
    "var argsWired=[];for(var i=0;i<expected;++i){argsWired[i]=argTypes[i+2].toWireType(destructors,arguments[i]);wired.push(argsWired[i])}"
    "var rv=cppInvokerFunc.apply(null,wired);"
    "if(needsDestructorStack){runDestructors(destructors)}else{for(var i=isClassMethodFunc?1:2;i<argTypes.length;++i){"
    "var param=i===1?thisWired:argsWired[i-2];if(argTypes[i].destructorFunction!==null){argTypes[i].destructorFunction(param)}}}"
    "if(returns){return argTypes[0].fromWireType(rv)}}}")
worker = replace_function(worker, "function __emval_get_method_caller(", "return __emval_addMethodCaller(invokerFunction)}",
    "function __emval_get_method_caller(argCount,argTypes){var types=__emval_lookupTypes(argCount,argTypes);var retType=types[0];"
    "var invokerFunction=function(handle,name,destructors,args){var offset=0;var values=[];"
    "for(var i=0;i<argCount-1;++i){values.push(types[1+i].readValueFromPointer(args+offset));offset+=types[i+1][\"argPackAdvance\"]}"
    "var rv=handle[name].apply(handle,values);"
    "for(var i=0;i<argCount-1;++i){if(types[i+1][\"deleteObject\"]){types[i+1].deleteObject(values[i])}}"
    "if(!retType.isVoid){return retType.toWireType(destructors,rv)}};"
    "return __emval_addMethodCaller(invokerFunction)}")
assert "new Function" not in worker and "new_(Function" not in worker
s = s.replace(m.group(0),
    'var voskBase = document.currentScript.src;\n'
    '    var WorkerFactory = function () { return new Worker(new URL("voskWorker.js", voskBase)); };')
open(out + "/vosk.js", "w").write(s)
open(out + "/voskWorker.js", "w").write(worker)
PY
  curl -fsL --retry 3 -o "$V/LICENSE" "https://www.apache.org/licenses/LICENSE-2.0.txt"
fi

for entry in "${MODELS[@]}"; do
  read -r name sum <<<"$entry"
  [ -s "$V/models/$name.tar.gz" ] && continue
  echo "Downloading $name"
  if [ -n "${VOSK_ZIPS:-}" ] && [ -s "$VOSK_ZIPS/$name.zip" ]; then cp "$VOSK_ZIPS/$name.zip" "$WORK/"; else
    curl -fL --retry 3 -o "$WORK/$name.zip" "https://alphacephei.com/vosk/models/$name.zip"
  fi
  echo "$sum  $WORK/$name.zip" | sha256sum -c -
  (cd "$WORK" && unzip -q "$name.zip" && tar czf "$V/models/$name.tar.gz" "$name")
done

echo "Captions engine and models ready in $V"
