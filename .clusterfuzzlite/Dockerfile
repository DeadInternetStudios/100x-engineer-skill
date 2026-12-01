# The image ClusterFuzzLite builds the fuzz targets in. The base image holds Node and the fuzzing tools. Dependabot keeps the digest current.
FROM gcr.io/oss-fuzz-base/base-builder-javascript@sha256:cdf6ee33dd590903eb6e223c8541b509a8ad38725cbf874e14d99ae8500e64b7
COPY . $SRC/100x-engineer-skill
COPY .clusterfuzzlite/build.sh $SRC/
WORKDIR $SRC/100x-engineer-skill

# The build says coverage (see .github/workflows/fuzz.yml), and a coverage build copies $SRC into the output, so that a coverage report can read the
# source. The honggfuzz tools in $SRC hold the word that marks a fuzz target, and the run step then takes them for targets and "finds" a crash in
# a compiler wrapper. Nothing here uses honggfuzz.
RUN rm -rf $SRC/honggfuzz
