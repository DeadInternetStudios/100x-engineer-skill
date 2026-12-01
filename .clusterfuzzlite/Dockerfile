# The image ClusterFuzzLite builds the fuzz targets in. The base image holds Node and the fuzzing tools. Dependabot keeps the digest current.
FROM gcr.io/oss-fuzz-base/base-builder-javascript@sha256:cdf6ee33dd590903eb6e223c8541b509a8ad38725cbf874e14d99ae8500e64b7
COPY . $SRC/100x-engineer-skill
COPY .clusterfuzzlite/build.sh $SRC/
WORKDIR $SRC/100x-engineer-skill
