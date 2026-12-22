// Copyright (c) Microsoft Corporation. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as fs from "fs";
import * as assert from "assert";
import * as path from "path";
import * as should from "should";
import Sinon = require("sinon");
import * as plist from "plist";

import { CordovaIosDeviceLauncher } from "../../src/debugger/cordovaIosDeviceLauncher";
import { ChildProcess } from "../../src/common/node/childProcess";
import { InternalErrorCode } from "../../src/common/error/internalErrorCode";

suite("cordovaIosDeviceLauncher", function () {
    const sandbox = Sinon.createSandbox();
    const iosProjectPath = path.join("testApp", "platforms", "ios");
    const infoPlistPath = path.join(iosProjectPath, "bar", "bar-Info.plist");
    const deviceListPath = "/tmp/123.ideviceinstaller";
    let readFileSyncMock: Sinon.SinonStub;

    setup(() => {
        const readdirMock: Sinon.SinonStub = sandbox.stub(fs.promises, "readdir");
        readdirMock.callThrough().withArgs(iosProjectPath).resolves(["foo", "bar.xcodeproj"]);
        readFileSyncMock = sandbox
            .stub(fs, "readFileSync")
            .callThrough()
            .withArgs(Sinon.match.in([infoPlistPath, deviceListPath]), "utf8");
    });

    teardown(() => sandbox.restore());

    test("should be able to find the bundle identifier", async () => {
        readFileSyncMock.returns(plist.build({ CFBundleIdentifier: "test.bundle.identifier" }));
        const bundleId = await CordovaIosDeviceLauncher.getBundleIdentifier("testApp");
        should.equal(bundleId, "test.bundle.identifier");
    });

    test("should reject a plist without a dictionary root", async () => {
        readFileSyncMock.returns(plist.build("test.bundle.identifier"));
        await assert.rejects(
            CordovaIosDeviceLauncher.getBundleIdentifier("testApp"),
            /Unable to read CFBundleIdentifier/,
        );
    });

    test("should reject a non-string bundle identifier", async () => {
        readFileSyncMock.returns(plist.build({ CFBundleIdentifier: 123 }));
        await assert.rejects(
            CordovaIosDeviceLauncher.getBundleIdentifier("testApp"),
            /Unable to read CFBundleIdentifier/,
        );
    });

    suite("getPathOnDevice", () => {
        setup(() => {
            sandbox.stub(ChildProcess.prototype, "execToString").resolves(deviceListPath);
            sandbox
                .stub(fs, "unlinkSync")
                .callThrough()
                .withArgs(deviceListPath)
                .returns(undefined);
        });

        test("should find the installed application's path", async () => {
            readFileSyncMock.returns(
                plist.build([
                    { CFBundleIdentifier: "other.bundle.identifier", Path: "/other.app" },
                    { CFBundleIdentifier: "test.bundle.identifier", Path: "/test.app" },
                ]),
            );
            const appPath = await CordovaIosDeviceLauncher.getPathOnDevice(
                "test.bundle.identifier",
            );
            should.equal(appPath, "/test.app");
        });

        test("should reject an application list without an array root", async () => {
            readFileSyncMock.returns(plist.build({ CFBundleIdentifier: "test.bundle.identifier" }));
            await assert.rejects(
                CordovaIosDeviceLauncher.getPathOnDevice("test.bundle.identifier"),
                { errorCode: InternalErrorCode.UnableToListInstalledApplicationsOnDevice },
            );
        });

        test("should reject a non-string application path", async () => {
            readFileSyncMock.returns(
                plist.build([{ CFBundleIdentifier: "test.bundle.identifier", Path: 123 }]),
            );
            await assert.rejects(
                CordovaIosDeviceLauncher.getPathOnDevice("test.bundle.identifier"),
                { errorCode: InternalErrorCode.UnableToListInstalledApplicationsOnDevice },
            );
        });
    });
});
