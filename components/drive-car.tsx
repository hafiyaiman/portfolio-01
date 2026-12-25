import Image from "next/image";

const wheels = ["left-[14.61%]", "left-[72.38%]"];

/**
 * Hafiy at the wheel, facing right. The wheels and the body are separate layers
 * so a scene can spin `[data-wheel]` and rock `[data-car-body]`.
 */
export function DriveCar() {
  return (
    <div className="relative aspect-[1030/350]">
      {wheels.map((position) => (
        <div
          key={position}
          data-wheel
          className={`absolute top-[58.43%] w-[14.66%] ${position}`}
        >
          <Image
            src="/img/hero/car-wheel.svg"
            alt=""
            width={160}
            height={160}
            className="h-auto w-full"
          />
        </div>
      ))}
      <div data-car-body className="absolute inset-0 origin-bottom">
        <Image
          src="/img/hero/car.svg"
          alt=""
          width={1030}
          height={350}
          className="h-auto w-full"
        />
      </div>
    </div>
  );
}
