// `server-only` is a build-time guard: importing it from a client bundle is a
// build error, which is the whole of what the package does. There is no client
// bundle in a unit test, so it stands in as nothing and the module under test
// can be read directly.
export {};
