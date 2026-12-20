class WebUI
{
  constructor()
  {
    // UV updates waiting to be sent, keyed by channel and corner. Only one request is in flight at a
    // time so dragging a handle doesn't flood the backend and responses can't arrive out of order.
    this.pendingUVs = new Map();
    this.uvRequestInFlight = false;
    // Gamma factors to send, by lamp, one request at a time like the regions
    this.pendingGammaFactors = new Map();
    this.gammaRequestInFlight = false;
    // Region move waiting for the corner updates before it
    this.pendingMove = null;

    this.activeChannelsNode = document.getElementById("activeChannelsList");
    this.activeChannelsNode.addEventListener("drop", (event) => {
      this._setChannelActivity(JSON.parse(event.dataTransfer.getData("channelData")).channelId, true);
    });

    this.inactiveChannelsNode = document.getElementById("inactiveChannelsList");
    this.inactiveChannelsNode.addEventListener("drop", (event) => {
      this._setChannelActivity(JSON.parse(event.dataTransfer.getData("channelData")).channelId, false);
    });

    document.addEventListener("dragover", (event) => {event.preventDefault();});

    this.activeChannels = {};

    this.screenWidget = new ScreenWidget(this);
    this.syncEnabled = true;
    this.staticScene = new StaticScenePanel(this);
    
    this.entertainmentConfigurationsNode = document.getElementById("entertainmentConfigurations");
    this.entertainmentConfigurationsSelectNode = document.getElementById("entertainmentConfigurationsSelect");
    this.entertainmentConfigurationsSelectNode.addEventListener("change", (event) => {this._setEntertainmentConfiguration(event.target.value);});

    this.availableSubsamplesNode = document.getElementById("availableSubsampleWidths");
    this.availableSubsamplesNode.addEventListener("change", (event) => {this._setSubsampleWidth(parseInt(event.target.value));});
    this.refreshRateInputNode = document.getElementById("refreshRate");
    this.refreshRateLimitNode = document.getElementById("refreshRateLimit");
    this.refreshRateInputNode.addEventListener("change", (event) => {this._setRefreshRate(event.target.valueAsNumber);});
    this.transitionSmoothingInputNode = document.getElementById("transitionSmoothing");
    this.processingInfoNode = document.getElementById("processingInfo");
    this.statusDotNode = document.getElementById("statusDot");

    // Captured monitors, and choosing them again
    this.monitorInfoNode = document.getElementById("monitorInfo");
    this.reselectMonitorsButton = document.getElementById("reselectMonitorsButton");
    this.reselectMonitorsButton.addEventListener("click", () => {this._reselectMonitors();});

    // Lamps listed, as last shown, and what the bridge told: an empty list says why it's empty
    this.channelsJson = null;
    this.bridgeReachable = true;
    this.entertainmentConfigurationCount = null;
    this.lampsSearchInFlight = false;
    this.lampsStatusNode = document.getElementById("lampsStatus");
    this.searchLampsButton = document.getElementById("searchLampsButton");
    this.searchLampsButton.addEventListener("click", () => {this._searchLamps(true);});
    this.monitorSelection = "idle";

    // Live color dot of each active lamp, and the last color shown, by channel ID
    this.lampSwatches = {};
    this.lampColors = {};
    this.lampColorsPaused = false;
    document.addEventListener("visibilitychange", () => {
      if(!document.hidden && this.lampColorsPaused){
        this.lampColorsPaused = false;
        this._refreshLampColors();
      }
    });
    window.addEventListener("resize", () => {this._redrawScreenWidget();});

    this.audioReactiveNode = document.getElementById("audioReactive");
    this.audioReactiveNode.addEventListener("change", (event) => {this._setAudioReactive(event.target.checked);});

    this.highlightBoostInputNode = document.getElementById("highlightBoost");
    this.highlightBoostLabelNode = document.getElementById("highlightBoostLabel");
    this.highlightBoostInputNode.addEventListener("input", (event) => {
      this.highlightBoostLabelNode.textContent = event.target.value;
      this._highlightPreset(this.boostPresets, event.target.valueAsNumber);
    });

    // Highlight boost strengths, values in percent
    this.boostPresets = [
      {button : document.getElementById("subtleBoostButton"), value : 20},
      {button : document.getElementById("moderateBoostButton"), value : 40},
      {button : document.getElementById("highBoostButton"), value : 60},
      {button : document.getElementById("intenseBoostButton"), value : 85}
    ];

    for(let preset of this.boostPresets){
      preset.button.addEventListener("click", () => {this._setHighlightBoost(preset.value);});
    }
    this.highlightBoostInputNode.addEventListener("change", (event) => {this._setHighlightBoost(event.target.valueAsNumber);});

    this.brightnessInputNode = document.getElementById("brightness");
    this.brightnessLabelNode = document.getElementById("brightnessLabel");
    this.brightnessInputNode.addEventListener("input", (event) => {this.brightnessLabelNode.textContent = event.target.value;});
    this.brightnessInputNode.addEventListener("change", (event) => {this._setBrightness(event.target.valueAsNumber);});
    this.transitionSmoothingLabelNode = document.getElementById("transitionSmoothingLabel");
    this.transitionSmoothingInputNode.addEventListener("input", (event) => {
      this.transitionSmoothingLabelNode.textContent = event.target.value;
      this._highlightSmoothingPreset(event.target.valueAsNumber);
    });
    this.transitionSmoothingInputNode.addEventListener("change", (event) => {this._setTransitionSmoothing(event.target.valueAsNumber);});

    // Quick switches between a direct and a smooth transition smoothing, values in percent
    this.smoothingPresets = [
      {button : document.getElementById("gamingPresetButton"), value : WebUI.GamingSmoothing},
      {button : document.getElementById("moviePresetButton"), value : WebUI.MovieSmoothing}
    ];

    for(let preset of this.smoothingPresets){
      preset.button.addEventListener("click", () => {this._setTransitionSmoothing(preset.value);});
    }

    // Lamps off, stopping the sync, or on again
    this.lightsOn = true;
    this.lightsButton = document.getElementById("lightsButton");
    this.lightsButton.addEventListener("click", () => {this._setLightsOn(!this.lightsOn);});

    this.previewButton = document.getElementById("previewButton");
    this.previewButtonTitle = this.previewButton.title;
    this.previewEnd = null;
    this.previewTimer = null;
    this.previewButton.addEventListener("click", () => {this._togglePreview();});

    this.saveProfileButton = document.getElementById("saveProfileButton");
    this.saveProfileButton.addEventListener("click", () => {this._saveProfile();});

    this.stopButton = document.getElementById("stopButton");
    this.stopButton.addEventListener("click", () => {this._askStopConfirmation()});
    
    this.overlay = document.getElementById("overlay");

    this.confirmStopButton = document.getElementById("confirmStopButton");
    this.confirmStopButton.addEventListener("click", () => {this._stop();});
    
    this.cancelStopButton = document.getElementById("cancelStopButton");
    this.cancelStopButton.addEventListener("click", () => {this._cancelStop();});

    // Escape closes the shutdown question, as dialogs do
    document.addEventListener("keydown", (event) => {
      if(event.key == "Escape" && document.getElementById("confirmStopSection").style.display != "none"){
        this._cancelStop();
      }
    });

    this.languageSelectNode = document.getElementById("languageSelect");
    this.languageSelectNode.value = I18n.setting;
    this.languageSelectNode.addEventListener("change", (event) => {I18n.setLanguage(event.target.value);});
  }


  initUI()
  {
    this._checkNotice();

    let channelsPromise = RequestUtils.get("/api/channels");
    channelsPromise.then((data) => {this._refreshChannelsLists(data);});
    channelsPromise.catch((error) => {log(error);});

    let displayInfoPromise = RequestUtils.get("/api/displayInfo");
    displayInfoPromise.then((data) => {this._displayInfoCallback(data);});
    displayInfoPromise.catch((error) => {log(error);});

    // Refreshed periodically: the grabber falls back to the CPU at runtime if the GPU path fails,
    // and monitors start or stop being captured as lamps move
    this._refreshProcessingInfo();
    // Also catches the lamps switched off or on, or the sync changed, from the tray. Without
    // lamps, such as while the bridge was unreachable, they're looked for until they show up.
    setInterval(() => {
      this._refreshProcessingInfo();
      this._refreshMonitors();
      this._refreshLightMode();
      if(this.channelsJson == "[]"){
        this._searchLamps(false);
      }
    }, 5000);

    this._refreshLampColors();
    this.staticScene.init();

    let entertainmentConfigurationsPromise = RequestUtils.get("/api/entertainmentConfigurations");
    entertainmentConfigurationsPromise.then((data) => {this._entertainmentConfigurationsCallback(data);});
    entertainmentConfigurationsPromise.catch((error) => {log(error);});
  }


  notifyUV(uvData)
  {
    let channelId = this.screenWidget.currentChannel.channelId;
    this.pendingUVs.set(`${channelId}:${uvData.type}`, {channelId : channelId, uvData : uvData});

    if(!this.uvRequestInFlight){
      this._sendPendingUV();
    }
  }


  _sendPendingUV()
  {
    let next = this.pendingUVs.entries().next();
    if(next.done){
      // A region moved right after dragging a corner: sent once the corners arrived
      if(this.pendingMove){
        let move = this.pendingMove;
        this.pendingMove = null;
        this.moveChannelRegion(move.channelId, move.monitor, move.uvs);
      }
      return;
    }

    let [key, pending] = next.value;
    this.pendingUVs.delete(key);
    this.uvRequestInFlight = true;

    RequestUtils.put(`/api/setChannelUV/${pending.channelId}`, JSON.stringify(pending.uvData))
    .then((checkedUVs) => {
      if(this.activeChannels[pending.channelId]){
        this.activeChannels[pending.channelId].uvs = checkedUVs;
      }

      // Don't move the handles back while newer positions are still waiting to be sent
      let isCurrentChannel = this.screenWidget.currentChannel && this.screenWidget.currentChannel.channelId == pending.channelId;
      if(isCurrentChannel && this.pendingUVs.size == 0){
        this.screenWidget.uvCallback(checkedUVs);
        // Moved left or right of other lamps, for the scenes
        this.staticScene.refreshLamps();
      }
    })
    .catch((error) => {log(error);})
    .finally(() => {
      this.uvRequestInFlight = false;
      this._sendPendingUV();
    });
  }


  /**
   * Moves a lamp's region, onto another monitor too
   */
  moveChannelRegion(channelId, monitor, uvs)
  {
    // Corner positions still on their way would land after the move, on the wrong monitor
    if(this.uvRequestInFlight || this.pendingUVs.size > 0){
      this.pendingMove = {channelId : channelId, monitor : monitor, uvs : uvs};
      return;
    }

    RequestUtils.put(`/api/setChannelMonitor/${channelId}`, JSON.stringify({monitor : monitor, uvs : uvs}))
    .then((channelData) => {
      let channel = this.activeChannels[channelId];
      if(channel){
        channel.uvs = channelData.uvs;
        channel.monitor = channelData.monitor;
        channel.monitorMissing = channelData.monitorMissing;
        this._fillChannelEntry(channel.node, channel);
        this.lampSwatches[channelId] = channel.node.querySelector(".lampSwatch");
      }

      // Moved left or right of other lamps, for the scenes
      this.staticScene.refreshLamps();
      this._refreshMonitors();
    })
    .catch((error) => {log(error);})
    .finally(() => {
      // The handles were hidden while moving
      if(this.screenWidget.currentChannel){
        this.screenWidget.showWidgets(true);
      }
      this._redrawScreenWidget();
    });
  }


  _reselectMonitors()
  {
    RequestUtils.post("/api/reselectMonitors", "{}")
    .then(() => {this._refreshMonitors();})
    .catch((error) => {log(error);});
  }


  _refreshMonitors()
  {
    RequestUtils.get("/api/displayInfo")
    .then((displayInfo) => {this._monitorsCallback(displayInfo);})
    .catch((error) => {log(error);});
  }


  _monitorsCallback(displayInfo)
  {
    let monitors = displayInfo.monitors;
    let shown = monitors.filter(monitor => monitor.active);
    if(shown.length == 0){
      shown = monitors;
    }

    this.monitorInfoNode.textContent = t("Source: ") + shown.map(monitor => monitor.description).join(" · ");

    let previousSelection = this.monitorSelection;
    this.monitorSelection = displayInfo.monitorSelection;

    let pending = displayInfo.monitorSelection == "pending";
    this.reselectMonitorsButton.disabled = pending;
    this.reselectMonitorsButton.textContent = t(pending ? "Waiting for the screen selection…" : "Monitors…");

    if(pending){
      // Until the dialog is answered. One timer at a time: every answer, the periodic refresh and
      // the button come here, and each scheduling its own would multiply the requests
      if(!this.pendingMonitorsTimer){
        this.pendingMonitorsTimer = setTimeout(() => {
          this.pendingMonitorsTimer = null;
          this._refreshMonitors();
        }, 2000);
      }
    }
    else if(previousSelection == "pending" && displayInfo.monitorSelection == "cancelled"){
      this.reselectMonitorsButton.textContent = t("Selection cancelled, nothing changed");
      setTimeout(() => {this.reselectMonitorsButton.textContent = t("Monitors…");}, 4000);
    }

    // Other monitors captured, from this page or another one: the lamps' monitor indices changed
    let layout = JSON.stringify(monitors.map(monitor => [monitor.name, monitor.x, monitor.y, monitor.width, monitor.height, monitor.pixelWidth, monitor.pixelHeight]));
    if(this.monitorsLayout !== undefined && layout != this.monitorsLayout){
      this.screenWidget.currentChannel = null;
      this.screenWidget.showWidgets(false);
      RequestUtils.get("/api/channels")
      .then((channels) => {this._refreshChannelsLists(channels);})
      .catch((error) => {log(error);});
    }
    this.monitorsLayout = layout;

    let monitorsChanged = JSON.stringify(monitors) != JSON.stringify(this.screenWidget.monitors);
    if(monitorsChanged){
      this.screenWidget.setDimensions(displayInfo.x, displayInfo.y, displayInfo.subsampleWidth, monitors);
      this._redrawScreenWidget();
      this._buildSubsampleOptions(displayInfo.subsampleResolutionCandidates, displayInfo.subsampleWidth);
      // The scenes order the lamps across the monitors' arrangement
      this.staticScene.refreshLamps();
    }
  }


  updateGammaFactor(gammaFactor)
  {
    if(!this.screenWidget.currentChannel){
      return;
    }

    if(gammaFactor == this.screenWidget.currentChannel.gammaFactor){
      return;
    }

    // The answer is for this lamp, even if another one is selected by then
    const channel = this.screenWidget.currentChannel;
    channel.gammaFactor = gammaFactor;

    // Sent one after the other, the newest of each lamp: in parallel, an older one could arrive
    // last and be the one saved
    this.pendingGammaFactors.set(channel.channelId, {channel : channel, gammaFactor : gammaFactor});
    if(!this.gammaRequestInFlight){
      this._sendPendingGammaFactor();
    }
  }


  _sendPendingGammaFactor()
  {
    let next = this.pendingGammaFactors.entries().next();
    if(next.done){
      return;
    }

    let [channelId, pending] = next.value;
    this.pendingGammaFactors.delete(channelId);
    this.gammaRequestInFlight = true;

    RequestUtils.put(`/api/setChannelGammaFactor/${channelId}`, JSON.stringify({gammaFactor : pending.gammaFactor}))
    .then((gammaFactorData) => {
      // A newer one waiting stays shown
      if(!this.pendingGammaFactors.has(channelId)){
        pending.channel.gammaFactor = Utils.truncate(gammaFactorData.gammaFactor, 2);
      }
    })
    .catch((error) => {log(error);})
    .finally(() => {
      this.gammaRequestInFlight = false;
      this._sendPendingGammaFactor();
    });
  }


  // keepFocus: the lamp was moved with its arrow, whose focus follows it into the other list
  _setChannelActivity(channelId, active, keepFocus = false)
  {
    let promise = RequestUtils.post(`/api/setChannelActivity/${channelId}`, JSON.stringify({active : active}));
    promise.then((data) => {
      this._refreshChannelsLists(data.channels);

      // The lists are built anew: keyboard users would otherwise start over at the top
      if(keepFocus){
        const list = active ? this.activeChannelsNode : this.inactiveChannelsNode;
        list.querySelector(`p[data-channel-id="${channelId}"] .moveLampButton`)?.focus();
      }

      if("newActiveChannelId" in data){
        this._manageChannel(data.newActiveChannelId);
      }
      else{
        this.screenWidget.showWidgets(false);
      }
    });
    promise.catch((error) => {log(error);});
  }


  _refreshChannelsLists(channels)
  {
    const activeChannels = channels.filter(channel => channel.active);
    const inactiveChannels = channels.filter(channel => !channel.active);

    // New lamp objects, none selected: the former selection would point at an object no longer
    // listed, possibly of another area whose lamps share channel ids
    this.screenWidget.currentChannel = null;
    this.screenWidget.showWidgets(false);

    this.activeChannels = {};
    this._refreshActiveChannels(activeChannels);
    this._refreshInactiveChannels(inactiveChannels);
    this.channelsJson = JSON.stringify(channels);
    this._refreshLampsStatus();

    if(channels.length == 0){
      this.screenWidget.setLegend(this._noLampsLegend());
    }
    else if(Object.keys(this.activeChannels).length == 0){
      this.screenWidget.setLegend(ScreenWidget.Legends.pleaseDrag);
      this.screenWidget.showWidgets(false);
    }
    else{
      this.screenWidget.setLegend(ScreenWidget.Legends.pleaseSelect);
    }
    
    this.screenWidget.showPreview();
    this.staticScene.refreshLamps();
  }


  onSyncChanged(syncEnabled)
  {
    this.syncEnabled = syncEnabled;
    this._refreshProcessingInfo();
  }


  _refreshActiveChannels(channels)
  {
    this.activeChannelsNode.innerHTML = "";
    this.lampSwatches = {};
    this.lampColors = {};
    for(let channelData of channels){
      let newChannelEntryNode = document.createElement("p");
      newChannelEntryNode.draggable = true;
      newChannelEntryNode.selected = false;

      let newChannel = new Channel(channelData, newChannelEntryNode)
      newChannelEntryNode.addEventListener("dragstart", (event) => {
        event.dataTransfer.setData("channelData", JSON.stringify(newChannel));
      });

      newChannelEntryNode.addEventListener("click", (event) => {
        this._manageChannel(channelData.channelId);
      });

      this._fillChannelEntry(newChannelEntryNode, newChannel);
      this.lampSwatches[newChannel.channelId] = newChannelEntryNode.querySelector(".lampSwatch");

      this.activeChannelsNode.appendChild(newChannelEntryNode);
      this.activeChannels[newChannel.channelId] = newChannel;
    }
  }


  _fillChannelEntry(entryNode, channel)
  {
    let swatch = document.createElement("span");
    swatch.className = "lampSwatch";

    let name = document.createElement("span");
    name.textContent = channel.formatMembers();

    let id = document.createElement("span");
    id.className = "hint";
    id.style.marginLeft = "auto";
    id.textContent = `#${channel.channelId}`;

    if(channel.node){
      // Selected with the keyboard too: a button of its own beside the arrow's, as one inside
      // another would be announced with the arrow's label
      let select = document.createElement("button");
      select.type = "button";
      select.className = "lampSelectButton";
      select.setAttribute("aria-pressed", entryNode.selected ? "true" : "false");
      select.replaceChildren(swatch, name, id);
      entryNode.replaceChildren(select);
    }
    else{
      entryNode.replaceChildren(swatch, name, id);
    }

    entryNode.title = channel.node
      ? t("{lamp}: the dot shows its current color. Click or press Enter to edit its screen region, drag to Available or use the arrow to stop driving it", {lamp : channel.formatMembers()})
      : t("{lamp}: not driven. Drag to Active or use the arrow to have it follow the screen", {lamp : channel.formatMembers()});

    if(channel.node && channel.monitorMissing){
      let missing = document.createElement("span");
      missing.className = "hint monitorMissing";
      missing.textContent = t("Monitor not captured – lamp is off");
      id.parentNode.insertBefore(missing, id);
      entryNode.title = t("The monitor this lamp followed isn't captured. Choose it again with \"Monitors…\", or drag the region onto a captured monitor.");
    }

    // Here, as the entry is filled again when its lamp changes: active lamps have their node
    this._addMoveButton(entryNode, channel.channelId, !channel.node);
  }


  // Moves a lamp to the other list without dragging: with the keyboard, a click or a touch
  _addMoveButton(entryNode, channelId, activate)
  {
    let button = document.createElement("button");
    button.type = "button";
    button.className = "moveLampButton";
    button.textContent = activate ? "←" : "→";
    const label = t(activate ? "Drive this lamp: move it to Active" : "Stop driving this lamp: move it to Available");
    button.title = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", (event) => {
      // Not a selection of the lamp
      event.stopPropagation();
      this._setChannelActivity(channelId, activate, true);
    });

    entryNode.dataset.channelId = channelId;
    entryNode.appendChild(button);
  }


  _setItemSelected(channelNode, selected)
  {
    channelNode.selected = selected;
    channelNode.querySelector(".lampSelectButton")?.setAttribute("aria-pressed", selected ? "true" : "false");

    if(channelNode.selected){
      channelNode.classList.add("selected");
    }
    else{
      channelNode.classList.remove("selected");
    }
  }


  _toggleClicked(channelNode)
  {
    this._setItemSelected(channelNode, !channelNode.selected);
  }


  _refreshInactiveChannels(channels)
  {
    this.inactiveChannelsNode.innerHTML = "";

    for(let channelData of channels){
      let newChannelEntryNode = document.createElement("p");
      newChannelEntryNode.draggable = true;

      let newChannel = new Channel(channelData)
      newChannelEntryNode.addEventListener("dragstart", (event) => {
        event.dataTransfer.setData("channelData", JSON.stringify(newChannel));
      });

      this._fillChannelEntry(newChannelEntryNode, newChannel);

      this.inactiveChannelsNode.appendChild(newChannelEntryNode);
    }
  }


  _displayInfoCallback(displayInfo)
  {
    let x = displayInfo.x;
    let y = displayInfo.y;
    let subsampleWidth = displayInfo.subsampleWidth;
    this.refreshRateInputNode.value = displayInfo.selectedRefreshRate;
    this.refreshRateInputNode.max = displayInfo.maxRefreshRate;

    let limitedBy = t((displayInfo.maxRefreshRate < displayInfo.displayRefreshRate) ? "Hue bridge limit" : "display refresh rate");
    this.refreshRateLimitNode.textContent = t("(max {max} Hz: {limitedBy}. Display: {display} Hz, bridge: {bridge} Hz)", {
      max : displayInfo.maxRefreshRate,
      limitedBy : limitedBy,
      display : displayInfo.displayRefreshRate,
      bridge : displayInfo.bridgeMaxRefreshRate
    });
    this.transitionSmoothingInputNode.value = displayInfo.selectedTransitionSmoothing;
    this.transitionSmoothingLabelNode.textContent = Math.round(displayInfo.selectedTransitionSmoothing);
    this._highlightSmoothingPreset(displayInfo.selectedTransitionSmoothing);

    this.highlightBoostInputNode.value = displayInfo.selectedHighlightBoost;
    this.highlightBoostLabelNode.textContent = Math.round(displayInfo.selectedHighlightBoost);
    this._highlightPreset(this.boostPresets, displayInfo.selectedHighlightBoost);
    this.audioReactiveNode.checked = displayInfo.selectedAudioReactive;

    this.brightnessInputNode.value = displayInfo.selectedBrightness;
    this.brightnessLabelNode.textContent = Math.round(displayInfo.selectedBrightness);

    this.screenWidget.setDimensions(x, y, subsampleWidth, displayInfo.monitors);
    // The lamps may have arrived before the monitors, which the scenes order them across
    this._redrawScreenWidget();
    this.staticScene.refreshLamps();
    this._monitorsCallback(displayInfo);
    this._buildSubsampleOptions(displayInfo.subsampleResolutionCandidates, subsampleWidth);
  }


  // The resolutions offered depend on the captured monitors: built again when they change
  _buildSubsampleOptions(subsampleResolutionCandidates, subsampleWidth)
  {
    this.availableSubsamplesNode.replaceChildren();

    // A width chosen for monitors captured before may not divide the current ones: still listed,
    // so the list shows the width in use instead of nothing
    let candidates = [...subsampleResolutionCandidates];
    if(subsampleWidth > 0 && !candidates.some(candidate => candidate.x == subsampleWidth) && this.screenWidget.width > 0){
      candidates.push({x : subsampleWidth, y : Math.max(1, Math.round(subsampleWidth * this.screenWidget.height / this.screenWidget.width))});
      candidates.sort((a, b) => a.x - b.x);
    }

    for(let subsampleCandidate of candidates.reverse()){
      let newOption = document.createElement("option");
      let width = subsampleCandidate.x;
      let height = subsampleCandidate.y;
      let percentage = width / this.screenWidget.width * 100;
      percentage = MathUtils.roundPrecision(percentage, 2);
      newOption.textContent = `${width}x${height} (${percentage}%)`;
      newOption.value = width;
      this.availableSubsamplesNode.appendChild(newOption);
    }

    this.availableSubsamplesNode.value = subsampleWidth.toString();
  }


  _setLightsOn(on)
  {
    this.lightsButton.disabled = true;

    RequestUtils.put("/api/setLightsOn", JSON.stringify(on))
    .then((data) => {
      this.showLightsOn(data.lightsOn);
      if(!data.succeeded){
        this.processingInfoNode.textContent = t("The bridge didn't switch every lamp");
      }
    })
    .catch((error) => {log(error);})
    .finally(() => {this.lightsButton.disabled = false;});
  }


  // Shows whether the lamps are on: off, the button switches them on again
  showLightsOn(on)
  {
    const changed = on !== this.lightsOn;
    this.lightsOn = on;
    // Named after what it does next
    this.lightsButton.textContent = t(on ? "Lamps off" : "Lamps on");
    document.body.classList.toggle("lightsOff", !on);

    if(changed){
      this._refreshProcessingInfo();
    }
  }


  _refreshLightMode()
  {
    RequestUtils.get("/api/lightMode")
    .then((lightMode) => {
      this.showLightsOn(lightMode.lightsOn);
      this.staticScene.showSync(lightMode.syncEnabled);
    })
    .catch((error) => {log(error);});
  }


  _refreshProcessingInfo()
  {
    if(!this.lightsOn){
      this.processingInfoNode.textContent = t("Lamps off · capture paused");
      this.statusDotNode.classList.remove("gpu", "cpu");
      return;
    }

    if(!this.syncEnabled){
      this.processingInfoNode.textContent = t("Capture paused · static scene");
      this.statusDotNode.classList.remove("gpu", "cpu");
      return;
    }

    RequestUtils.get("/api/processingInfo")
    .then((processingInfo) => {
      if(!this.syncEnabled || !this.lightsOn){
        return;
      }

      this.processingInfoNode.textContent = `${processingInfo.backend} · ${processingInfo.details}`;
      this.statusDotNode.classList.toggle("gpu", processingInfo.backend == "GPU");
      this.statusDotNode.classList.toggle("cpu", processingInfo.backend != "GPU");
    })
    .catch((error) => {log(error);});
  }


  // Why there are no lamps: an unreachable bridge, no area, or an area without lamps
  _noLampsLegend()
  {
    if(!this.bridgeReachable){
      return ScreenWidget.Legends.bridgeUnreachable;
    }
    if(this.entertainmentConfigurationCount === 0){
      return ScreenWidget.Legends.noArea;
    }
    return ScreenWidget.Legends.noChannel;
  }


  _refreshLampsStatus()
  {
    const empty = this.channelsJson == "[]";
    this.lampsStatusNode.style.display = empty ? "block" : "none";
    this.lampsStatusNode.textContent = empty ? t(this._noLampsLegend()) : "";
    if(empty){
      this.screenWidget.setLegend(this._noLampsLegend());
    }
  }


  // Asks the bridge now for its areas and lamps. byUser: from the button, which tells the result
  _searchLamps(byUser)
  {
    if(this.lampsSearchInFlight){
      return;
    }
    this.lampsSearchInFlight = true;

    if(byUser){
      clearTimeout(this.searchLampsButtonTimeout);
      this.searchLampsButton.disabled = true;
      this.searchLampsButton.textContent = t("Searching…");
    }

    RequestUtils.post("/api/searchLamps", JSON.stringify(null))
    .then((data) => {
      this._entertainmentConfigurationsCallback(data);
      // Listed anew only if they changed: that ends the editing of a region
      if(JSON.stringify(data.channels) != this.channelsJson){
        this._refreshChannelsLists(data.channels);
      }
      else{
        this._refreshLampsStatus();
      }

      if(byUser){
        this.searchLampsButton.textContent = data.bridgeReachable ? t("Lamps found: {count}", {count : data.channels.length}) : t("Bridge not reachable");
      }
    })
    .catch((error) => {
      log(error);
      if(byUser){
        this.searchLampsButton.textContent = t("Bridge not reachable");
      }
    })
    .finally(() => {
      this.lampsSearchInFlight = false;
      if(byUser){
        this.searchLampsButton.disabled = false;
        this.searchLampsButtonTimeout = setTimeout(() => {this.searchLampsButton.textContent = t("Search");}, 3000);
      }
    });
  }


  _entertainmentConfigurationsCallback(entertainmentConfigurationsData)
  {
    let entertainmentConfigurations = entertainmentConfigurationsData.entertainmentConfigurations;
    let currentEntertainmentConfigurationId = entertainmentConfigurationsData.currentEntertainmentConfigurationId;

    if("bridgeReachable" in entertainmentConfigurationsData){
      this.bridgeReachable = entertainmentConfigurationsData.bridgeReachable;
    }
    this.entertainmentConfigurationCount = entertainmentConfigurations.length;
    this._refreshLampsStatus();

    // Shown once there's a choice; also called again after a refused switch, so built anew
    this.entertainmentConfigurationsNode.style.display = entertainmentConfigurations.length > 1 ? "block" : "none";
    this.entertainmentConfigurationsSelectNode.replaceChildren();

    for(let entertainmentConfiguration of entertainmentConfigurations){
      let newOption = document.createElement("option");
      newOption.textContent = entertainmentConfiguration.name;
      newOption.value = entertainmentConfiguration.entertainmentConfigurationId;
      this.entertainmentConfigurationsSelectNode.appendChild(newOption);
    }

    this.entertainmentConfigurationsSelectNode.value = currentEntertainmentConfigurationId;
  }


  // Selects a lamp to edit its region, unless it already is
  selectChannel(channelId)
  {
    const channel = this.activeChannels[channelId];
    if(channel && !channel.node.selected){
      this._manageChannel(channelId);
    }
  }


  _manageChannel(channelId)
  {
    for(let loopChannelId of Object.keys(this.activeChannels)){
      let channelNode = this.activeChannels[loopChannelId].node;
      if(loopChannelId != channelId){
        this._setItemSelected(channelNode, false);
      }
      else{
        this._toggleClicked(channelNode);
      }
    }

    if(!this.activeChannels[channelId].node.selected){
      this.screenWidget.setLegend(ScreenWidget.Legends.pleaseSelect);
      this.screenWidget.showWidgets(false);
      this.screenWidget.showPreview();
      this.screenWidget.currentChannel = null;

      return;
    }
    else{
      this.screenWidget.showPreview(channelId);
    }

    this.screenWidget.setLegend(ScreenWidget.Legends.none);

    const channel = this.activeChannels[channelId];
    let channelPromise = RequestUtils.get(`/api/channel/${channelId}`);
    channelPromise.then((channelData) => {
      // The lamps may have been listed again meanwhile, such as after an area switch, or another
      // lamp selected
      if(this.activeChannels[channelId] !== channel || !channel.node.selected){
        return;
      }

      channel.uvs = channelData.uvs;
      channel.monitor = channelData.monitor;
      this.screenWidget.initChannelRegion(channel);
    });
    channelPromise.catch((error) => {log(error);});
  }


  _setEntertainmentConfiguration(entertainmentConfigurationId)
  {
    this._showLoading(true, t("Switching configuration..."));
    let promise = RequestUtils.put("/api/setEntertainmentConfiguration", JSON.stringify(entertainmentConfigurationId));

    promise.then((entertainmentConfigurationData) => {
      this._refreshChannelsLists(entertainmentConfigurationData.channels)
      this.screenWidget.showPreview();
      this.screenWidget.showWidgets(false);
      this._showLoading(false);
    });
    promise.catch((error) => {
      log(error);
      this._showLoading(false);

      // Back to the area actually streamed to
      RequestUtils.get("/api/entertainmentConfigurations")
      .then((data) => {this._entertainmentConfigurationsCallback(data);})
      .catch((error) => {log(error);});
    });
  }


  // Starts the preview, or stops the running one
  _togglePreview()
  {
    if(this.previewEnd){
      RequestUtils.delete("/api/preview", JSON.stringify(null))
      .then((data) => {this.showPreviewRunning(data.remaining);})
      .catch((error) => {log(error);});
      return;
    }

    RequestUtils.post("/api/preview", JSON.stringify(null))
    .then((data) => {this.showPreviewRunning(data.duration);})
    .catch((error) => {log(error);});
  }


  /**
   * Counts down on the preview button while a preview runs
   */
  showPreviewRunning(remaining)
  {
    clearTimeout(this.previewTimer);
    this.previewEnd = remaining > 0 ? Date.now() + remaining * 1000 : null;

    let tick = () => {
      let left = this.previewEnd ? Math.ceil((this.previewEnd - Date.now()) / 1000) : 0;
      let running = left > 0;

      this.previewButton.classList.toggle("running", running);
      this.previewButton.textContent = running ? t("Stop preview · {left} s", {left : left}) : t("Preview");
      this.previewButton.title = running ? t("Stops the preview: the lamps go back to the screen or the static scene") : this.previewButtonTitle;

      if(!running){
        this.previewEnd = null;
        return;
      }

      this.previewTimer = setTimeout(tick, 250);
    };

    tick();
  }


  _refreshLampColors()
  {
    // One request at a time, about 4 times per second
    // Nothing to show while the page is hidden: resumed by the visibilitychange listener
    if(document.hidden){
      this.lampColorsPaused = true;
      return;
    }

    RequestUtils.get("/api/currentColors")
    .then((channelColors) => {
      for(let channelColor of channelColors){
        let rgb = ColorUtils.xyBrightnessToRgb(channelColor.r, channelColor.g, channelColor.b);
        let color = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;

        // Every style change repaints: skip lamps whose color didn't change
        if(this.lampColors[channelColor.channelId] == color){
          continue;
        }
        this.lampColors[channelColor.channelId] = color;

        let swatch = this.lampSwatches[channelColor.channelId];
        if(swatch){
          let glow = Math.round(4 + 10 * Math.min(1, channelColor.b));
          swatch.style.background = color;
          swatch.style.boxShadow = `0 0 ${glow}px ${Math.round(glow / 3)}px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.6)`;
        }

        this.screenWidget.setRegionColor(channelColor.channelId, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.55)`);
      }
    })
    .catch((error) => {log(error);})
    .finally(() => {setTimeout(() => {this._refreshLampColors();}, WebUI.LampColorsInterval);});
  }


  _redrawScreenWidget()
  {
    this.screenWidget.layout();

    let currentChannel = this.screenWidget.currentChannel;
    this.screenWidget.showPreview(currentChannel ? currentChannel.channelId : null);

    if(currentChannel && currentChannel.uvs){
      this.screenWidget.uvCallback(currentChannel.uvs);
    }
  }


  _setSubsampleWidth(subsampleWidth)
  {
    let promise = RequestUtils.put("/api/setSubsampleWidth", JSON.stringify(subsampleWidth));
    promise.then((displayInfo) => {
      this.screenWidget.setDimensions(displayInfo.x, displayInfo.y, displayInfo.subsampleWidth);
      this._redrawScreenWidget();
    });
    promise.catch((error) => {log(error);});
  }


  _setRefreshRate(refreshRate){
    let promise = RequestUtils.put("/api/setRefreshRate", JSON.stringify(refreshRate));
    promise.then((data) => {this._setRefreshRateCallback(data.refreshRate);});
    promise.catch((error) => {log(error);});
  }


  _setRefreshRateCallback(refreshRate)
  {
    this.refreshRateInputNode.value = refreshRate;
  }


  _highlightSmoothingPreset(transitionSmoothing)
  {
    this._highlightPreset(this.smoothingPresets, transitionSmoothing);
  }


  _highlightPreset(presets, value)
  {
    for(let preset of presets){
      preset.button.classList.toggle("active", Math.round(value) == preset.value);
    }
  }


  _setBrightness(brightness)
  {
    RequestUtils.put("/api/setBrightness", JSON.stringify(brightness))
    .then((data) => {
      this.brightnessInputNode.value = data.brightness;
      this.brightnessLabelNode.textContent = Math.round(data.brightness);
    })
    .catch((error) => {log(error);});
  }


  _setHighlightBoost(highlightBoost)
  {
    RequestUtils.put("/api/setHighlightBoost", JSON.stringify(highlightBoost))
    .then((data) => {
      this.highlightBoostInputNode.value = data.highlightBoost;
      this.highlightBoostLabelNode.textContent = Math.round(data.highlightBoost);
      this._highlightPreset(this.boostPresets, data.highlightBoost);
    })
    .catch((error) => {log(error);});
  }


  _setAudioReactive(audioReactive)
  {
    RequestUtils.put("/api/setAudioReactive", JSON.stringify(audioReactive))
    .then((data) => {this.audioReactiveNode.checked = data.audioReactive;})
    .catch((error) => {log(error);});
  }


  _setTransitionSmoothing(transitionSmoothing){
    let promise = RequestUtils.put("/api/setTransitionSmoothing", JSON.stringify(transitionSmoothing));
    promise.then((data) => {this._setTransitionSmoothingCallback(data.transitionSmoothing);});
    promise.catch((error) => {log(error);});
  }


  _setTransitionSmoothingCallback(transitionSmoothing)
  {
    this.transitionSmoothingInputNode.value = transitionSmoothing;
    this.transitionSmoothingLabelNode.textContent = Math.round(transitionSmoothing);
    this._highlightSmoothingPreset(transitionSmoothing);
  }


  _saveProfile()
  {
    // The answer shows on the button for a moment: a failed save must not pass for a saved one
    const showResult = (text) => {
      this.saveProfileButton.textContent = t(text);
      clearTimeout(this.saveProfileResetTimer);
      this.saveProfileResetTimer = setTimeout(() => {this.saveProfileButton.textContent = t("Save profile");}, 3000);
    };

    this.saveProfileButton.disabled = true;
    RequestUtils.post("/api/saveProfile", JSON.stringify(null))
      .then(() => {showResult("Profile saved");})
      .catch((error) => {
        log(error);
        showResult("Saving failed");
      })
      .finally(() => {this.saveProfileButton.disabled = false;});
  }


  // Until the current version of the notice is accepted, it covers the light manager
  _checkNotice()
  {
    RequestUtils.get("/api/notice")
    .then((data) => {
      if(!data.accepted){
        this._showNotice();
      }
    })
    .catch((error) => {log(error);});
  }


  _showNotice()
  {
    let section = document.getElementById("noticeSection");
    let acceptButton = document.getElementById("acceptNoticeButton");

    Notice.render(document.getElementById("notice"), (confirmed) => {acceptButton.disabled = !confirmed;});
    acceptButton.onclick = () => {
      RequestUtils.put("/api/acceptNotice", JSON.stringify(null))
      .then((data) => {
        if(data.accepted){
          section.style.display = "none";
          this.overlay.classList.remove("notice");
          this._showOverlay(false);
        }
      })
      .catch((error) => {log(error);});
    };

    this.overlay.classList.add("notice");
    section.style.display = "block";
    this._showOverlay(true);
  }


  _askStopConfirmation()
  {
    // Not the answer of a former attempt
    document.getElementById("stopError").textContent = "";
    document.getElementById("confirmStopSection").style.display = "block";
    // On the harmless answer
    this._showOverlay(true, this.cancelStopButton);
  }


  _cancelStop()
  {
    // The section too: the overlay is shown again for other messages, such as while switching areas
    document.getElementById("confirmStopSection").style.display = "none";
    this._showOverlay(false);
  }


  // The overlay covers the light manager: what's behind can't be reached, by the keyboard either,
  // and the focus goes back where it was once it's closed
  _showOverlay(shown, focusNode = null)
  {
    const wasShown = this.overlay.style.display == "block";
    if(shown && !wasShown){
      this.focusBeforeOverlay = document.activeElement;
    }

    this.overlay.style.display = shown ? "block" : "none";
    for(let node of document.querySelectorAll("body > header, body > main, body > footer")){
      node.inert = shown;
    }

    if(shown){
      // Named after its visible section's first text, for screen readers
      const section = [...this.overlay.querySelector(".overlayContent").children].find(node => node.style.display == "block");
      const label = section && section.querySelector("p, strong");
      if(label){
        label.id = label.id || `${section.id}Label`;
        this.overlay.setAttribute("aria-labelledby", label.id);
      }

      (focusNode || this.overlay.querySelector(".overlayContent")).focus();
    }
    else if(wasShown && this.focusBeforeOverlay && document.contains(this.focusBeforeOverlay)){
      this.focusBeforeOverlay.focus();
      this.focusBeforeOverlay = null;
    }
  }


  _stop()
  {
    const stopError = document.getElementById("stopError");
    stopError.textContent = "";

    let promise = RequestUtils.post("/api/stop", JSON.stringify(null));
    promise.then((data) => {
      if(!data.succeeded){
        stopError.textContent = t("Halomux couldn't be shut down.");
        return;
      }

      document.getElementById("confirmStopSection").style.display = "none";
      document.getElementById("stoppedInfoSection").style.display = "block";
      this._showOverlay(true);
      this._reloadOnceRunning();
    });
    promise.catch((error) => {
      log(error);
      stopError.textContent = t("Halomux couldn't be shut down.");
    });
  }


  // Started again, such as from the tray's menu: the page comes back instead of staying on
  // "Halomux is now off". Answers until it's down are those of the service still ending.
  _reloadOnceRunning(wasDown = false)
  {
    setTimeout(() => {
      RequestUtils.get("/api/version")
      .then(() => {
        if(wasDown){
          location.reload();
        }
        else{
          this._reloadOnceRunning(false);
        }
      })
      .catch(() => {this._reloadOnceRunning(true);});
    }, WebUI.RestartCheckInterval);
  }


  _showLoading(show, loadingText = null)
  {
    let loadingInfoSectionNode = document.getElementById("loadingInfoSection");

    if(show){
      loadingInfoSectionNode.style.display = "block";
      if(loadingText !== null){
        document.getElementById("loadingTextInfo").textContent = loadingText;
      }
      this._showOverlay(true);
    }
    else{
      loadingInfoSectionNode.style.display = "none";
      this._showOverlay(false);
    }
  }
}


// Interval between live lamp color updates [ms]. Each update costs a frame in the web engine:
// 4 per second keep the dots live at about half the CPU time of 8
WebUI.LampColorsInterval = 250;

// Checks whether the stopped service runs again [ms]
WebUI.RestartCheckInterval = 2000;

// Transition smoothing presets [%]
WebUI.GamingSmoothing = 10;
WebUI.MovieSmoothing = 60;
