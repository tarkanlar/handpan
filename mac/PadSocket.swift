import Foundation
import Network

// The helper passes a per-listener capability to the page in the URL fragment.
// A browser must present both the expected Origin and that capability. All
// callbacks, including reads and writes, run on the main queue with the sensor.
@MainActor
final class PadSocket {
    var onReady: ((UInt16, String) -> Void)?
    var onCommand: ((String) -> Void)?
    var onDisconnect: (() -> Void)?
    var onError: ((String) -> Void)?

    private var listener: NWListener?
    private var token = ""
    private var connections = [ObjectIdentifier: NWConnection]()
    private var paired: NWConnection?
    private var pendingWrites = 0

    func start() throws {
        guard listener == nil else { return }
        let webSocket = NWProtocolWebSocket.Options()
        webSocket.autoReplyPing = true
        webSocket.maximumMessageSize = 8192
        webSocket.setClientRequestHandler(.main) { _, headers in
            let origins = headers.filter { $0.name.lowercased() == "origin" }.map(\.value)
            let allow = origins == ["https://handpan.pumpit.app"]
            return .init(status: allow ? .accept : .reject, subprotocol: nil)
        }
        let tcp = NWProtocolTCP.Options()
        tcp.noDelay = true
        let params = NWParameters(tls: nil, tcp: tcp)
        params.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: .any)
        params.defaultProtocolStack.applicationProtocols.insert(webSocket, at: 0)
        let server = try NWListener(using: params)
        listener = server
        var rng = SystemRandomNumberGenerator()
        token = (0..<16).map { _ in String(format: "%02x", UInt8.random(in: .min ... .max, using: &rng)) }.joined()
        server.stateUpdateHandler = { [weak self, weak server] state in
            MainActor.assumeIsolated {
                guard let self, let server, self.listener === server else { return }
                switch state {
                case .ready:
                    if let port = server.port { self.onReady?(port.rawValue, self.token) }
                case .failed, .waiting:
                    self.stop()
                    self.onError?("Unable to open the local Handpan connection.")
                default: break
                }
            }
        }
        server.newConnectionHandler = { [weak self, weak server] connection in
            MainActor.assumeIsolated {
                guard let self, let server, self.listener === server, self.connections.count < 4 else {
                    connection.cancel()
                    return
                }
                self.accept(connection)
            }
        }
        server.start(queue: .main)
    }

    func stop() {
        listener?.cancel()
        listener = nil
        token = ""
        for connection in connections.values { close(connection) }
    }

    private func close(_ connection: NWConnection) {
        guard connections.removeValue(forKey: ObjectIdentifier(connection)) != nil else { return }
        connection.forceCancel()
        if paired === connection {
            paired = nil
            pendingWrites = 0
            onDisconnect?()
        }
    }

    private func accept(_ connection: NWConnection) {
        connections[ObjectIdentifier(connection)] = connection
        connection.stateUpdateHandler = { [weak self, weak connection] state in
            MainActor.assumeIsolated {
                guard let self, let connection else { return }
                switch state {
                case .failed, .waiting, .cancelled: self.close(connection)
                case .ready: self.receive(connection)
                default: break
                }
            }
        }
        connection.start(queue: .main)
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self, weak connection] in
            guard let self, let connection, paired !== connection else { return }
            close(connection)
        }
    }

    private func receive(_ connection: NWConnection) {
        guard connections[ObjectIdentifier(connection)] != nil else { return }
        connection.receiveMessage { [weak self, weak connection] data, context, complete, error in
            MainActor.assumeIsolated {
                guard let self, let connection, self.connections[ObjectIdentifier(connection)] != nil else { return }
                let meta = context?.protocolMetadata(definition: NWProtocolWebSocket.definition)
                    as? NWProtocolWebSocket.Metadata
                guard error == nil, complete, let meta else { return self.close(connection) }
                if meta.opcode == .ping || meta.opcode == .pong { return self.receive(connection) }
                guard meta.opcode == .text, let data, data.count <= 64,
                      let message = String(data: data, encoding: .utf8) else { return self.close(connection) }
                if self.paired === connection {
                    switch message {
                    case "start", "stop", "ping": self.onCommand?(message)
                    default: return self.close(connection)
                    }
                } else {
                    guard self.paired == nil, message == "pair " + self.token else { return self.close(connection) }
                    self.paired = connection
                    self.send("paired")
                }
                self.receive(connection)
            }
        }
    }

    func send(_ text: String) {
        guard let connection = paired else { return }
        // Dropping a batch could orphan an active contact. End the session
        // instead if the receiver falls far behind real-time playback.
        guard pendingWrites < 64 else { return close(connection) }
        pendingWrites += 1
        let meta = NWProtocolWebSocket.Metadata(opcode: .text)
        let context = NWConnection.ContentContext(identifier: "handpan", metadata: [meta])
        connection.send(content: Data(text.utf8), contentContext: context, isComplete: true,
                        completion: .contentProcessed { [weak self, weak connection] error in
            MainActor.assumeIsolated {
                guard let self, let connection, self.paired === connection else { return }
                self.pendingWrites -= 1
                if error != nil { self.close(connection) }
            }
        })
    }
}
