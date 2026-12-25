/* global AudioWorkletProcessor, registerProcessor */
// The microphone of a dictation (src/app/ui/voice/mic-capture.js): the sound of the first channel is handed to the page in pieces of 1024 samples. A worklet has to be a file
// of the site itself (the content security policy allows no other).

class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.piece = new Float32Array(1024);
    this.length = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) {
      for (let index = 0; index < channel.length; index += 1) {
        this.piece[this.length] = channel[index];
        this.length += 1;
        if (this.length === this.piece.length) {
          this.port.postMessage(this.piece.slice(0));
          this.length = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('voice-capture', VoiceCapture);
