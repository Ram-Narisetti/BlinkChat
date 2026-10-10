#!/usr/bin/env bash
if [ -z "$JAVA_HOME" ]; then
    export JAVA_HOME="/c/Program Files/Java/jdk-24"
fi
export MAVEN_HOME="/c/Users/kanta/apache-maven/apache-maven-3.9.9"
"$MAVEN_HOME/bin/mvn" "$@"
