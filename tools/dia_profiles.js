// macOS JavaScript for Automation, using the Apple Events in Dia.sdef.
ObjC.import("AppKit");

function moveTab(dia, profiles, [sourceName, destinationName, url]) {
    const sources = profiles.filter(profile => profile.name === sourceName);
    const destinations = profiles.filter(profile => profile.name === destinationName);
    if (sources.length !== 1) return {error: "source_profile"};
    if (destinations.length !== 1) return {error: "destination_profile"};

    const source = sources[0].ref;
    const destination = destinations[0].ref;
    const matches = source.tabs().filter(tab => tab.url() === url);
    if (matches.length === 0) return {error: "tab_missing"};
    if (matches.length > 1) return {error: "tab_ambiguous"};
    if (destination.tabs().some(tab => tab.url() === url)) {
        return {error: "destination_has_tab"};
    }

    // Check the resolved objects again before sending the one mutating event.
    const tab = matches[0];
    if (source.name() !== sourceName || destination.name() !== destinationName || tab.url() !== url) {
        return {error: "selection_changed"};
    }
    dia.move(tab, {to: destination});

    // Dia can apply the move asynchronously. Verify both ends without sending it again.
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const sourceHasUrl = source.tabs().some(tab => tab.url() === url);
        const destinationCount = destination.tabs().filter(tab => tab.url() === url).length;
        if (!sourceHasUrl && destinationCount === 1) {
            return {moved: true, sourceProfile: sourceName, destinationProfile: destinationName};
        }
        $.NSThread.sleepForTimeInterval(0.1);
    }
    return {error: "move_unverified"};
}

function run([operation, ...args]) {
    const count = {list: 0, move: 3}[operation];
    if (args.length !== count || args.some(arg => !arg)) {
        return JSON.stringify({error: "invalid_arguments"});
    }
    if (operation === "move" && args[0] === args[1]) {
        return JSON.stringify({error: "same_profile"});
    }
    const running = $.NSRunningApplication.runningApplicationsWithBundleIdentifier("company.thebrowser.dia");
    if (Number(running.count) !== 1) return JSON.stringify({error: "dia_not_running"});

    try {
        // Address the running process. A bundle-addressed event can launch Dia if it has quit.
        const dia = Application(Number(running.objectAtIndex(0).processIdentifier));
        const windows = dia.windows();
        if (windows.length === 0) return JSON.stringify({error: "no_window"});

        const profiles = windows[0].profiles().map(ref => ({ref, name: ref.name()}));
        if (operation === "list") return JSON.stringify({profiles: profiles.map(profile => profile.name)});
        return JSON.stringify(moveTab(dia, profiles, args));
    } catch (error) {
        // Native exception text can include browsing data.
        const code = Number(error.errorNumber) === -1743 ? "permission_denied" : "native_error";
        return JSON.stringify({error: code});
    }
}
