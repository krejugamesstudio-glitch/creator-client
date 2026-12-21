#!/bin/bash
# Builds the in-game mod (creatorbadges) for Minecraft 26.2 Fabric, without Gradle.
# Minecraft 26.x is not obfuscated, so the classes compile straight against the game jar.
#   JDK25=/path/to/jdk-25  CLASSPATH_FILE=cp.txt  ./build.sh
# cp.txt: the compile classpath (Minecraft 26.2 + its libraries + Fabric loader + Fabric API modules):
#   (cd classpath && ./gradlew -q printClasspath > ../cp26.txt)      (the first run downloads Minecraft, a few minutes)
# FABRIC_API_JARS (optional): a folder of extra Fabric API module jars, if the classpath file does not have them.
# The result goes to ../../resources/mods/creatorbadges-26.2.jar (bundled with the launcher).
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../resources/mods/creatorbadges-26.2.jar"
BUILD="$HERE/build"
CP="$(cat "$CLASSPATH_FILE")"
if [ -n "$FABRIC_API_JARS" ]; then CP="$CP:$(ls "$FABRIC_API_JARS"/*.jar | tr '\n' ':')"; fi
rm -rf "$BUILD" && mkdir -p "$BUILD"
find "$HERE/src" -name '*.java' > "$BUILD/sources.txt"
"$JDK25/bin/javac" -nowarn -proc:none -encoding UTF-8 --release 25 -cp "$CP" -d "$BUILD" @"$BUILD/sources.txt"
rm "$BUILD/sources.txt"
cp -r "$HERE/res"/. "$BUILD/"
rm -f "$OUT"
"$JDK25/bin/jar" --create --file "$OUT" --manifest "$HERE/res/META-INF/MANIFEST.MF" -C "$BUILD" .
rm -rf "$BUILD"
echo "built $OUT"
