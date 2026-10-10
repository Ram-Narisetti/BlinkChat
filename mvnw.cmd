@REM Maven wrapper batch script
@echo off
setlocal
if not defined JAVA_HOME (
    set "JAVA_HOME=C:\Program Files\Java\jdk-24"
)
set "MAVEN_HOME=C:\Users\kanta\apache-maven\apache-maven-3.9.9"
"%MAVEN_HOME%\bin\mvn.cmd" %*
