/**
 * تایپ‌های کتابخانهٔ node-zklib (بسته تایپ ندارد)
 * فقط همان بخش‌هایی که در خواندن تردد استفاده می‌شود اعلام شده است.
 */
declare module "node-zklib" {
  export type ZkAttendanceRecord = {
    userSn?: number
    deviceUserId: string | number
    recordTime: Date
    ip?: string
  }

  export type ZkInfo = {
    userCounts: number
    logCounts: number
    logCapacity: number
  }

  export default class ZKLib {
    constructor(ip: string, port?: number, timeout?: number, inport?: number)
    createSocket(): Promise<boolean>
    getInfo(): Promise<ZkInfo>
    getAttendances(): Promise<{ data: ZkAttendanceRecord[]; err: unknown }>
    disconnect(): Promise<void>
  }
}
