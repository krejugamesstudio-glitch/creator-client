#!/bin/bash
# Builds the in-game mod (creatorbadges) for Minecraft 26.2 Fabric, without Gradle.
# Minecraft 26.x is not obfuscated, so the classes compile straight against the game jar.
#   JDK25=/path/to/jdk-25  CLASSPATH_FILE=cp.txt  FABRIC_API_JARS=/path/to/extracted/fabric-api/META-INF/jars  ./build.sh
# cp.txt: the game's -cp line (Minecraft 26.2 + its libraries + Fabric loader), e.g. from the launcher's launch command.
# FABRIC_API_JARS: the module jars unzipped from fabric-api-0.161.2+26.2.jar (META-INF/jars/*.jar).
# The result goes to ../../resources/mods/creatorbadges-26.2.jar (bundled with the launcher).
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../resources/mods/creatorbadges-26.2.jar"
BUILD="$HERE/build"
CP="$(cat "$CLASSPATH_FILE"):$(ls "$FABRIC_API_JARS"/*.jar | tr '\n' ':')"
rm -rf "$BUILD" && mkdir -p "$BUILD"
find "$HERE/src" -name '*.java' > "$BUILD/sources.txt"
"$JDK25/bin/javac" -nowarn -proc:none -encoding UTF-8 --release 25 -cp "$CP" -d "$BUILD" @"$BUILD/sources.txt"
rm "$BUILD/sources.txt"
cp -r "$HERE/res"/. "$BUILD/"
rm -f "$OUT"
"$JDK25/bin/jar" --create --file "$OUT" --manifest "$HERE/res/META-INF/MANIFEST.MF" -C "$BUILD" .
rm -rf "$BUILD"
echo "built $OUT"
