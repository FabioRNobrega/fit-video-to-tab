.PHONY: test test-build test-clean caption-model

DOCKER_IMAGE := fill-video-tests

# Build the test image. Nothing is installed on the host — Node, npm
# packages, and browsers all live inside the image.
test-build:
	docker build -f tests/Dockerfile -t $(DOCKER_IMAGE) .

# Run the Playwright regression suite inside Docker.
test: test-build
	docker run --rm $(DOCKER_IMAGE)

# Remove the built test image.
test-clean:
	docker rmi $(DOCKER_IMAGE) 2>/dev/null || true

# Download the captions engine and models again into extension/vendor/vosk/ (they
# are committed; use this to refresh them or after changing pinned versions).
caption-model:
	./scripts/fetchCaptionModel.sh
