const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, "../../packages/shared");
const rootWebNodeModules = path.resolve(projectRoot, "../../node_modules");

const config = getDefaultConfig(projectRoot);

// Watch only packages/shared outside apps/mobile (never root Next.js node_modules)
config.watchFolders = [sharedRoot];

// Prefer apps/mobile/node_modules while keeping standard nested node_modules
// lookups (e.g. expo-router/node_modules/@expo/metro-runtime) working cleanly.
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, "node_modules")];

const escapedRootNm = rootWebNodeModules
  .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  .replace(/\\\\/g, "[/\\\\]");
const existingBlock = Array.isArray(config.resolver.blockList)
  ? config.resolver.blockList
  : config.resolver.blockList
    ? [config.resolver.blockList]
    : [];

config.resolver.blockList = [
  ...existingBlock,
  new RegExp(`^${escapedRootNm}[/\\\\].*`),
];

config.resolver.extraNodeModules = {
  "@shongi/shared": sharedRoot,
  react: path.resolve(projectRoot, "node_modules/react"),
  "react-dom": path.resolve(projectRoot, "node_modules/react-dom"),
  "react-native": path.resolve(projectRoot, "node_modules/react-native"),
};

const upstreamResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const delegate = upstreamResolveRequest || context.resolveRequest;
  if (moduleName.startsWith("@/")) {
    const target = path.resolve(projectRoot, "src", moduleName.slice(2));
    return delegate(context, target, platform);
  }
  if (moduleName === "@shongi/shared") {
    return delegate(context, path.resolve(sharedRoot, "index.ts"), platform);
  }
  if (moduleName.startsWith("@shongi/shared/")) {
    const sub = moduleName.slice("@shongi/shared/".length);
    return delegate(context, path.resolve(sharedRoot, sub), platform);
  }
  if (
    moduleName === "react" ||
    moduleName === "react-dom" ||
    moduleName === "react-native"
  ) {
    return delegate(
      context,
      path.resolve(projectRoot, "node_modules", moduleName),
      platform
    );
  }
  return delegate(context, moduleName, platform);
};

module.exports = config;
