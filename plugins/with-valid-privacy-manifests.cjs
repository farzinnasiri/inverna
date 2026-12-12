/**
 * React Native's prebuilt dependencies carry SocketRocket's privacy manifest
 * with an empty NSPrivacyAccessedAPITypes list. Apple counts an empty list as
 * invalid and asks for the key to be left out (technote TN3181, error
 * ITMS-91056), so this takes it out of the files before the app is put together.
 *
 * It's done twice: after `pod install`, and again in the build, because a
 * Release build unpacks React Native's Release copy over the first one.
 *
 * Remove it once a React Native release ships that manifest without the empty
 * key: unzip an .ipa and look at ReactNativeDependencies_SocketRocket.bundle.
 */
const { withPodfile } = require('expo/config-plugins')

const MARK = '# Inverna: valid privacy manifests'

/** Takes the key out of every manifest under `$dir` where it's an empty list; everything else is left as it is. */
const CLEAN = `find "$dir" -name PrivacyInfo.xcprivacy -print | while IFS= read -r manifest; do
  if [ "$(plutil -extract NSPrivacyAccessedAPITypes raw -o - "$manifest" 2>/dev/null)" = "0" ]; then
    plutil -remove NSPrivacyAccessedAPITypes "$manifest" && echo "Inverna: removed an empty NSPrivacyAccessedAPITypes from $manifest"
  fi
done`

const POST_INSTALL = `
    ${MARK}
    clean_manifests = <<~'SH'
${CLEAN.replace(/^/gm, '      ')}
    SH
    rn_deps = installer.pods_project.targets.find { |t| t.name == 'ReactNativeDependencies' }
    if rn_deps
      swap = rn_deps.build_phases.find { |p| p.respond_to?(:shell_script) && p.name.to_s.include?('[RNDeps]') }
      raise 'plugins/with-valid-privacy-manifests.cjs: the [RNDeps] build step is gone; see whether the fix is still needed.' unless swap
      swap.shell_script = "#{swap.shell_script}\\ndir=\\"$PODS_ROOT/ReactNativeDependencies\\"\\n#{clean_manifests}" unless swap.shell_script.include?('Inverna: removed')
      system({ 'dir' => File.join(installer.sandbox.root.to_s, 'ReactNativeDependencies') }, 'sh', '-c', clean_manifests) or raise 'Could not clean the privacy manifests'
    end
`

module.exports = function withValidPrivacyManifests(config) {
  return withPodfile(config, (mod) => {
    const podfile = mod.modResults.contents
    if (podfile.includes(MARK)) return mod
    // Right after React Native's own post_install work, inside the same block.
    const call = podfile.indexOf('react_native_post_install(')
    const end = call === -1 ? -1 : podfile.indexOf('\n    )\n', call)
    if (end === -1) throw new Error('with-valid-privacy-manifests: no react_native_post_install(...) in the Podfile')
    const at = end + '\n    )\n'.length
    mod.modResults.contents = podfile.slice(0, at) + POST_INSTALL + podfile.slice(at)
    return mod
  })
}
